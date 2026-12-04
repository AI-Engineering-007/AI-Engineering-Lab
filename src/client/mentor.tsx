import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Copy, Trash2, X } from 'lucide-react';
import { askMentorPrompt } from '../shared/lesson-markdown';
import { blockRef, lessonRef, type MentorExport, type MentorFeedback, type MentorPreview, type MentorReceipt, type MentorRecommendation, type MentorSelection } from '../shared/mentor';
import { exerciseResultKey, type GlossaryCatalog, type Lesson } from '../shared/model';
import { Api, ApiError, bootstrap, downloadText } from './api';
import type { Draft, Learner } from './learner';
import { LessonFeedback } from './lesson-feedback';
import { blockOptions, CopyText, errorMessage, scopeBlockId, scopeLabel, useMentorHistory } from './mentor-common';
import { Prose } from './prose';

type Props = { api: Api; lesson: Lesson; glossary: GlossaryCatalog; learner: Learner; drafts: Record<string, Draft> };
export type MentorMode = { kind: 'ask' | 'remark' | 'sync' | 'editor'; blockId?: string };
const titles: Record<MentorMode['kind'], string> = { ask: 'Спросить наставника', remark: 'Замечание для редактора', sync: 'Синхронизация обучения', editor: 'Отзыв о уроке для редактора' };

function useOperation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const pending = useRef(false);
  const reset = () => { setError(''); setStatus(''); };
  const run = async (operation: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    reset();
    try { await operation(); }
    catch (error) { setError(errorMessage(error)); }
    finally { pending.current = false; setBusy(false); }
  };
  return { busy, error, status, run, reset, setStatus };
}

async function saveDrafts(learner: Learner) {
  await learner.flushAll();
  if (learner.hasUnsaved()) throw new Error('В уроке есть несохранённые записи. Вернись к ним, чтобы повторить сохранение или разрешить конфликт.');
}

function PrivacyFields({ lesson, drafts, selection, onChange }: Pick<Props, 'lesson' | 'drafts'> & {
  selection: MentorSelection; onChange: (selection: MentorSelection) => void;
}) {
  const labels = new Map(blockOptions(lesson).map(option => [option.id, option.label]));
  for (const block of lesson.sections.flatMap(section => section.blocks)) if (block.type === 'exercise') labels.set(exerciseResultKey(block.id), `Результат · ${block.title}`);
  labels.set('lesson-notes', 'Личные заметки');
  labels.set('stop-note', 'Точка остановки');
  const candidates = Object.values(drafts).filter(draft => draft.saved.kind === 'text' && draft.text.trim() &&
    (selection.blockId ? [selection.blockId, exerciseResultKey(selection.blockId)].includes(draft.saved.key) : labels.has(draft.saved.key)));
  return <details className="mentor-disclosure">
    <summary>Личные данные{selection.answerKeys.length + Number(selection.includeProject) > 0 ? ` · выбрано ${selection.answerKeys.length + Number(selection.includeProject)}` : ''}</summary>
    <p>Проверь, можно ли передавать эти записи во внешний чат.</p>
    {candidates.map(draft => <label className="mentor-check" key={draft.saved.key}>
      <input type="checkbox" checked={selection.answerKeys.includes(draft.saved.key)} onChange={event => {
        const key = draft.saved.key;
        const answerKeys = event.target.checked ? [...selection.answerKeys, key] : selection.answerKeys.filter(answerKey => answerKey !== key);
        onChange({ ...selection, answerKeys });
      }} />
      {labels.get(draft.saved.key)}
    </label>)}
    <label className="mentor-check"><input type="checkbox" checked={selection.includeProject} onChange={event => onChange({ ...selection, includeProject: event.target.checked })} />Сводка проекта</label>
  </details>;
}

const sourceLabels: Record<MentorFeedback['source'], string> = { ask: 'Вопрос наставнику', remark: 'Замечание для редактора', sync: 'Синхронизация обучения', stale: 'Синхронизация, устаревший контекст' };

// Answer drafts survive closing the dialog while the page is open.
const answerDrafts = new Map<string, string>();

function AddAnswer({ api, record, onSaved }: { api: Api; record: MentorFeedback; onSaved: () => void }) {
  const [markdown, setMarkdown] = useState(() => answerDrafts.get(record.id) ?? '');
  const operation = useOperation();
  useEffect(() => { answerDrafts.set(record.id, markdown); }, [record.id, markdown]);
  return <details className="mentor-answer">
    <summary>Добавить ответ наставника</summary>
    <fieldset disabled={operation.busy}>
      <label className="mentor-field">Ответ наставника<textarea value={markdown} rows={4} maxLength={50_000} onChange={event => { setMarkdown(event.target.value); operation.reset(); }} /></label>
      <button disabled={!markdown.trim()} onClick={() => void operation.run(async () => {
        await api.put('/api/mentor/feedback', { id: record.id, blockId: scopeBlockId(record.scope), question: record.question, markdown });
        answerDrafts.delete(record.id);
        onSaved();
      })}>Сохранить ответ</button>
    </fieldset>
    {operation.error && <p className="mentor-error" role="alert">{operation.error}</p>}
  </details>;
}

function HistoryItem({ api, lesson, record, onChange }: { api: Api; lesson: Lesson; record: MentorFeedback; onChange: () => void }) {
  const remark = record.source === 'remark';
  const text = remark ? record.remark : record.question;
  const own = (record.source === 'ask' || remark) && Boolean(text);
  const noun = remark ? 'замечание' : 'вопрос';
  const [confirming, setConfirming] = useState(false);
  const operation = useOperation();
  return <li className="mentor-history-item">
    <div className="mentor-question-row">
      <p className={`mentor-question ${text ? '' : 'unknown'}`}>{text ?? 'Вопрос неизвестен'}</p>
      {own && !confirming && <button className="icon-button mentor-delete" aria-label={`Удалить ${noun} «${text}»`} title={`Удалить ${noun}`} onClick={() => setConfirming(true)}><Trash2 size={16} aria-hidden="true" /></button>}
    </div>
    <p className="mentor-history-meta">{sourceLabels[record.source]} · {scopeLabel(lesson, record.scope)} · версия контента <code>{record.contentRevision}</code> · {new Date(record.createdAt).toLocaleString('ru-RU')}</p>
    {confirming && <div className="mentor-confirm" role="group" aria-label="Подтверждение удаления">
      <span>{remark ? 'Удалить замечание?' : 'Удалить вопрос и ответ наставника?'} Отменить удаление нельзя.</span>
      <button className="text-button" disabled={operation.busy} onClick={() => void operation.run(async () => {
        await api.delete(`/api/mentor/feedback/${record.id}`);
        answerDrafts.delete(record.id);
        onChange();
      })}>Да, удалить</button>
      <button className="text-button" disabled={operation.busy} onClick={() => setConfirming(false)}>Отмена</button>
      {operation.error && <p className="mentor-error" role="alert">{operation.error}</p>}
    </div>}
    {remark ? null : record.markdown
      ? <details className="mentor-answer"><summary>Ответ наставника</summary><Prose interactiveGlossary={false}>{record.markdown}</Prose></details>
      : own && <AddAnswer api={api} record={record} onSaved={onChange} />}
  </li>;
}

// Groups lesson-wide history by lesson section in reading order; questions about the whole lesson come first.
function sectionGroups(lesson: Lesson, records: MentorFeedback[]) {
  const blockSection = new Map(lesson.sections.flatMap(section => section.blocks.map(block => [blockRef(block.id), section] as const)));
  const groups = [{ id: 'lesson', title: 'Урок целиком', records: records.filter(record => record.scope === lessonRef(lesson.id)) },
    ...lesson.sections.map(section => ({ id: section.id, title: section.title, records: records.filter(record => blockSection.get(record.scope) === section) }))];
  return groups.filter(group => group.records.length);
}

// Collapsed by default; the summary shows how many records are inside.
// Remarks for the editor have their own list; every other history shows questions and mentor feedback only.
function MentorHistoryPanel({ api, lesson, scope, wholeLesson = false, remarks = false, title, empty = 'Сохранённых вопросов здесь пока нет.', version, onChange }: {
  api: Api; lesson: Lesson; scope?: string; wholeLesson?: boolean; remarks?: boolean; title: string; empty?: string; version: number; onChange: () => void;
}) {
  const { history, error, retry } = useMentorHistory(version);
  const lessonScopes = new Set([lessonRef(lesson.id), ...blockOptions(lesson).map(option => option.ref)]);
  const records = history?.feedback.filter(record => (record.source === 'remark') === remarks && (wholeLesson ? lessonScopes.has(record.scope) : !scope || record.scope === scope));
  const list = (items: MentorFeedback[]) => <ol className="mentor-history-list">
    {items.map(record => <HistoryItem key={record.id} api={api} lesson={lesson} record={record} onChange={onChange} />)}
  </ol>;
  return <details className="mentor-section mentor-history">
    <summary><h3>{title}{records && <span className="mentor-history-count"> ({records.length})</span>}</h3></summary>
    {!history && !error && <p role="status">Загружаю историю…</p>}
    {error && <p role="alert">{error} <button className="text-button" onClick={retry}>Повторить</button></p>}
    {history && !records?.length && <p>{empty}</p>}
    {records && records.length > 0 && (wholeLesson
      ? sectionGroups(lesson, [...records].reverse()).map(group => <section className="mentor-history-group" key={group.id} aria-label={group.title}>
        <h4>{group.title} <span className="mentor-history-count">({group.records.length})</span></h4>{list(group.records)}
      </section>)
      : list(records))}
    {!scope && !wholeLesson && history && history.exchanges.length > 0 && <details className="mentor-disclosure">
      <summary>Экспортированные запросы ({history.exchanges.length})</summary>
      {history.exchanges.map(({ context, response, receipt }) => <details className="mentor-history-entry" key={context.requestId}>
        <summary>{receipt ? 'Ответ применён' : 'Контекст экспортирован'} · {new Date(context.timestamp).toLocaleString('ru-RU')}</summary>
        <p>{context.currentLesson.selectedBlock?.section ?? context.currentLesson.title} · версия контекста {context.baseRevision}</p>
        {receipt && <p>Квитанция <code>{receipt.responseId}</code> · новая версия {receipt.revision}</p>}
        {response && <><Prose interactiveGlossary={false}>{response.rationale}</Prose>{receipt?.recommendation && <ActionSummary recommendation={receipt.recommendation} />}</>}
        <details className="mentor-disclosure"><summary>Экспортированный JSON</summary><pre>{JSON.stringify(context, null, 2)}</pre></details>
        {response && <details className="mentor-disclosure"><summary>Сохранённый ответ</summary><pre>{JSON.stringify(response, null, 2)}</pre></details>}
      </details>)}
    </details>}
  </details>;
}

// Ask drafts live for the page session, so closing the dialog to paste into a chat does not lose the question.
// `savedId` belongs to the exact `savedText`: copying the same text again does not create a second history entry.
const askDrafts = new Map<string, { question: string; savedText?: string; savedId?: string }>();

function AskMentor({ api, lesson, glossary, blockId }: Pick<Props, 'api' | 'lesson' | 'glossary'> & { blockId?: string }) {
  const scope = blockOptions(lesson).find(option => option.id === blockId);
  const scopeRef = scope?.ref ?? lessonRef(lesson.id);
  const [question, setQuestion] = useState(() => askDrafts.get(scopeRef)?.question ?? '');
  const [historyVersion, setHistoryVersion] = useState(0);
  const operation = useOperation();
  useEffect(() => { askDrafts.set(scopeRef, { ...askDrafts.get(scopeRef), question }); }, [scopeRef, question]);
  const prompt = useMemo(() => askMentorPrompt(lesson, glossary, question, blockId), [lesson, glossary, question, blockId]);
  const saveQuestion = () => void operation.run(async () => {
    const draft = askDrafts.get(scopeRef);
    const id = draft?.savedText === question && draft.savedId ? draft.savedId : crypto.randomUUID();
    askDrafts.set(scopeRef, { question, savedText: question, savedId: id });
    await api.put('/api/mentor/feedback', { id, blockId, question });
    setHistoryVersion(version => version + 1);
    operation.setStatus('Вопрос сохранён в истории. Ответ наставника можно добавить под ним.');
  });
  return <>
    <label className="mentor-field">Учебный вопрос<textarea data-mentor-focus value={question} rows={3} maxLength={4000} onChange={event => { setQuestion(event.target.value); operation.reset(); }} /></label>
    <CopyText value={prompt} label="Полный промпт" name="ask-mentor.md" disabled={!question.trim() || operation.busy} onCopy={saveQuestion} />
    {operation.error && <p className="mentor-error" role="alert">{operation.error}</p>}
    {operation.status && <p role="status">{operation.status}</p>}
    <MentorHistoryPanel api={api} version={historyVersion} onChange={() => setHistoryVersion(version => version + 1)} lesson={lesson} scope={scopeRef} wholeLesson={!blockId} title={blockId ? 'Вопросы и ответы' : 'Вопросы по всему уроку'} />
  </>;
}

// Remark drafts live for the page session, like Ask drafts. `savedId` belongs to the exact `savedText`, so a retry after a lost response does not create a second remark.
const remarkDrafts = new Map<string, { text: string; savedText?: string; savedId?: string }>();

function RemarkForm({ api, lesson, blockId }: Pick<Props, 'api' | 'lesson'> & { blockId: string }) {
  const scopeRef = blockRef(blockId);
  const [text, setText] = useState(() => remarkDrafts.get(scopeRef)?.text ?? '');
  const [historyVersion, setHistoryVersion] = useState(0);
  const operation = useOperation();
  useEffect(() => { remarkDrafts.set(scopeRef, { ...remarkDrafts.get(scopeRef), text }); }, [scopeRef, text]);
  const save = () => void operation.run(async () => {
    const draft = remarkDrafts.get(scopeRef);
    const id = draft?.savedText === text && draft.savedId ? draft.savedId : crypto.randomUUID();
    remarkDrafts.set(scopeRef, { text, savedText: text, savedId: id });
    await api.put('/api/mentor/remarks', { id, blockId, text });
    remarkDrafts.delete(scopeRef);
    setText('');
    setHistoryVersion(version => version + 1);
    operation.setStatus('Замечание сохранено. Оно войдёт в «Отзыв о уроке для редактора».');
  });
  return <>
    <label className="mentor-field">Замечание<textarea data-mentor-focus value={text} rows={3} maxLength={4000}
      placeholder="Что непонятно или мешает в этом блоке? Как исправить, если есть идея."
      onChange={event => { setText(event.target.value); operation.reset(); }}
      onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && text.trim()) { event.preventDefault(); save(); } }} /></label>
    <p className="mentor-hint">Замечание сохранится здесь. Все замечания к уроку соберутся в «Отзыв о уроке для редактора».</p>
    <div className="mentor-actions"><button className="primary-button" disabled={!text.trim() || operation.busy} onClick={save}>Сохранить замечание</button></div>
    {operation.error && <p className="mentor-error" role="alert">{operation.error}</p>}
    {operation.status && <p role="status">{operation.status}</p>}
    <MentorHistoryPanel api={api} version={historyVersion} onChange={() => setHistoryVersion(version => version + 1)} lesson={lesson} scope={scopeRef} remarks title="Замечания к этому блоку" empty="Замечаний к этому блоку пока нет." />
  </>;
}

// The last choice between a question and a remark is kept while the page is open, so a series of remarks takes one click each.
let lastBlockKind: 'ask' | 'remark' = 'ask';

function ActionSummary({ recommendation }: { recommendation: MentorRecommendation }) {
  return <div className="mentor-action-summary">
    <h4>{recommendation.label}</h4>
    <dl><dt>Цель</dt><dd>{recommendation.action.objective}</dd><dt>Почему сейчас</dt><dd>{recommendation.action.reason}</dd><dt>Ожидаемый результат</dt><dd>{recommendation.action.expectedResult}</dd></dl>
  </div>;
}

function ImportReview({ preview }: { preview: MentorPreview }) {
  const { response, labels } = preview;
  const refs = (items: string[]) => items.map(ref => labels[ref]).join(', ');
  return <div className="mentor-review">
    <h3>Что сохранится</h3>
    <h4>Ответ наставника</h4>
    <Prose interactiveGlossary={false}>{response.reply}</Prose>
    <h4>Обоснование</h4>
    <Prose interactiveGlossary={false}>{response.rationale}</Prose>
    {response.evidenceRefs.length > 0 && <p>Источники ответа · {refs(response.evidenceRefs)}</p>}
    {response.findings.length > 0 && <><h4>Наблюдения</h4><ul>{response.findings.map(({ text, basisRefs }, index) => <li key={index}>{text}{basisRefs.length > 0 && <small> · {refs(basisRefs)}</small>}</li>)}</ul></>}
    {response.unknowns.length > 0 && <><h4>Что осталось неизвестным</h4><ul>{response.unknowns.map((text, index) => <li key={index}>{text}</li>)}</ul></>}
    {response.operations.map(op => <div key={op.opId}><h4>Обратная связь · {labels[op.scope]}</h4><Prose interactiveGlossary={false}>{op.markdown}</Prose><p>{op.rationale}</p>{op.evidenceRefs.length > 0 && <p>Источники · {refs(op.evidenceRefs)}</p>}</div>)}
    {preview.recommendation && <><h4>Следующее действие на экране «Сегодня»</h4><ActionSummary recommendation={preview.recommendation} /></>}
  </div>;
}

// The goal, scope and pasted response survive closing the dialog (including a stray backdrop click) while the page is open.
// Personal-record choices are not kept: they are confirmed again for every export.
const syncDraft = { question: '', blockId: undefined as string | undefined, raw: '' };

function SyncMentor({ api, lesson, learner, drafts, onRecommendation }: Props & { onRecommendation: (recommendation: MentorRecommendation | null) => void }) {
  const [selection, setSelection] = useState<MentorSelection>({ question: syncDraft.question, blockId: syncDraft.blockId, answerKeys: [], includeProject: false });
  const [context, setContext] = useState<MentorExport>();
  const [raw, setRaw] = useState(syncDraft.raw);
  useEffect(() => { syncDraft.question = selection.question; syncDraft.blockId = selection.blockId; syncDraft.raw = raw; }, [selection.question, selection.blockId, raw]);
  const [preview, setPreview] = useState<MentorPreview>();
  const [receipt, setReceipt] = useState<MentorReceipt>();
  const [historyVersion, setHistoryVersion] = useState(0);
  const [repair, setRepair] = useState('');
  const [fallback, setFallback] = useState(false);
  const fallbackField = useRef<HTMLTextAreaElement>(null);
  const operation = useOperation();
  useEffect(() => {
    if (fallback) { fallbackField.current?.focus(); fallbackField.current?.select(); }
  }, [fallback]);
  const update = (next: MentorSelection) => { setSelection(next); setContext(undefined); setFallback(false); operation.reset(); };
  const changeRaw = (next: string) => { setRaw(next); setPreview(undefined); setReceipt(undefined); setRepair(''); operation.reset(); };
  const refreshContext = async () => {
    await saveDrafts(learner);
    setContext(await api.put<MentorExport>('/api/mentor/context', selection));
    setFallback(false);
  };
  const exportContext = (format: 'copy' | 'prompt' | 'json' | 'schema') => operation.run(async () => {
    if (!context) return;
    await saveDrafts(learner);
    try {
      const { requestId, timestamp } = context.context;
      const exported = await api.put<MentorExport>('/api/mentor/requests', { selection, requestId, timestamp, fingerprint: context.fingerprint });
      setHistoryVersion(version => version + 1);
      if (format === 'copy') {
        try { await navigator.clipboard.writeText(exported.prompt); setFallback(false); operation.setStatus('Пакет скопирован. Вставь его в ChatGPT.'); }
        catch { setFallback(true); fallbackField.current?.focus(); fallbackField.current?.select(); }
      } else {
        if (format === 'prompt') downloadText('mentor-prompt.md', exported.prompt);
        if (format === 'json') downloadText('context.json', JSON.stringify(exported.context, null, 2));
        if (format === 'schema') downloadText('response.schema.json', exported.schema);
        operation.setStatus('Пакет зарегистрирован. Можно перенести его в ChatGPT.');
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'export_changed') {
        setContext(undefined);
        await refreshContext();
      }
      throw error;
    }
  });
  const review = () => operation.run(async () => {
    await saveDrafts(learner);
    setRepair('');
    try { setPreview(await api.put<MentorPreview>('/api/mentor/preview', { raw })); }
    catch (error) {
      setPreview(undefined);
      if (error instanceof ApiError && ['invalid_response_json', 'invalid_response_schema', 'invalid_action_target', 'unknown_ref', 'duplicate_operation', 'revision_mismatch', 'epoch_mismatch'].includes(error.code)) {
        const promptHeader = `Исправь предыдущий ответ для того же экспортированного запроса. Ошибка приложения: ${error.message}\nВерни один JSON-объект по схеме ниже. Возьми requestId, instanceEpoch и baseRevision из исходного контекста. Используй только ref из пакета.`;
        const schemaResponse = context ? undefined : await fetch('/api/mentor/schema', { cache: 'no-store' }).catch(() => undefined);
        const currentSchema = context?.schema ?? (schemaResponse?.ok ? await schemaResponse.text() : '');
        if (currentSchema) setRepair(`${promptHeader}\n\n${currentSchema}`);
      }
      throw error;
    }
  });
  const apply = () => operation.run(async () => {
    if (!preview) return;
    await saveDrafts(learner);
    try {
      const applied = await api.put<MentorReceipt>('/api/mentor/apply', { raw, fingerprint: preview.fingerprint });
      setReceipt(applied);
      setHistoryVersion(version => version + 1);
      if (applied.recommendation) onRecommendation(applied.recommendation);
      void bootstrap().then(data => onRecommendation(data.recommendation)).catch(() => undefined);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'stale_response') setPreview({ ...preview, stale: error.message });
      throw error;
    }
  });
  const confirmed = receipt ?? preview?.receipt;
  return <>
    <p>Перенеси пакет в ChatGPT, затем вставь сюда полученный JSON и проверь предложения.</p>
    <fieldset disabled={operation.busy}>
      <section className="mentor-section" aria-labelledby="mentor-export-title">
        <h3 id="mentor-export-title">Учебный контекст</h3>
        <label className="mentor-field">Что обсудить<select value={selection.blockId ?? ''} onChange={event => update({ ...selection, blockId: event.target.value || undefined, answerKeys: [] })}>
          <option value="">Весь урок</option>{blockOptions(lesson).map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
        </select></label>
        <label className="mentor-field">Цель синхронизации<textarea data-mentor-focus rows={2} placeholder="Например, помоги выбрать следующий шаг после моего ответа" value={selection.question} maxLength={4000} onChange={event => update({ ...selection, question: event.target.value })} /></label>
        <PrivacyFields lesson={lesson} drafts={drafts} selection={selection} onChange={update} />
        <button className={context ? '' : 'primary-button'} onClick={() => void operation.run(refreshContext)}>Просмотреть контекст</button>
        {context && <div className="mentor-review">
          <h4>{context.context.currentLesson.title}{context.context.currentLesson.selectedBlock && ` · ${context.context.currentLesson.selectedBlock.section}`}</h4>
          <p>Версия контекста {context.context.baseRevision} · личных записей {context.context.answers.length} · {context.context.projectContext ? 'сводка проекта включена' : 'сводка проекта исключена'}</p>
          <details className="mentor-disclosure"><summary>Данные пакета (JSON)</summary><pre>{JSON.stringify(context.context, null, 2)}</pre></details>
          <details className="mentor-disclosure"><summary>Промпт для ChatGPT</summary><pre>{context.prompt}</pre></details>
          <div className="mentor-actions">
            <button className="primary-button" onClick={() => void exportContext('copy')}><Copy size={16} aria-hidden="true" />Копировать пакет</button>
            <button onClick={() => void exportContext('prompt')}><ArrowDownToLine size={16} aria-hidden="true" />Скачать промпт</button>
          </div>
          <div className="mentor-actions">
            <button className="text-button" onClick={() => void exportContext('json')}>Скачать JSON контекста</button>
            <button className="text-button" onClick={() => void exportContext('schema')}>Скачать схему ответа</button>
          </div>
          {fallback && <><textarea ref={fallbackField} readOnly aria-label="Готовый пакет" value={context.prompt} rows={5} /><p role="status">Текст выделен. Скопируй его вручную или скачай промпт.</p></>}
        </div>}
      </section>
      <section className="mentor-section" aria-labelledby="mentor-import-title">
        <h3 id="mentor-import-title">Ответ наставника</h3>
        <label className="mentor-field">Ответ в JSON<textarea className="mentor-json" value={raw} maxLength={256_000} rows={5} onChange={event => changeRaw(event.target.value)} /></label>
        <label className="mentor-field">Или открой JSON-файл<input type="file" accept=".json,application/json" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void operation.run(async () => {
            if (file.size > 2 * 1024 * 1024) throw new Error('Файл превышает 2 МБ.');
            const text = await file.text();
            if (text.length > 256_000) throw new Error('Ответ превышает 256 000 символов.');
            changeRaw(text);
          });
        }} /></label>
        <button className={raw.trim() && !preview ? 'primary-button' : ''} disabled={!raw.trim()} onClick={() => void review()}>Проверить ответ</button>
        {repair && <details className="mentor-disclosure"><summary>Промпт для исправления ответа</summary><CopyText key={repair} value={repair} label="Промпт для исправления" name="mentor-repair.md" defaultOpen /></details>}
        {confirmed ? <div className="mentor-review" role="status"><h3>{preview?.receipt ? 'Этот ответ уже применён' : 'Ответ применён'}</h3><p>Квитанция <code>{confirmed.responseId}</code> · версия контекста {confirmed.revision}</p></div> : preview && <>
          {preview.stale ? <div className="mentor-review">
            <h4>Учебный контекст устарел</h4><p>{preview.stale}</p><Prose interactiveGlossary={false}>{preview.response.reply}</Prose>
            <button onClick={() => void operation.run(async () => {
              await api.put('/api/mentor/stale-feedback', { raw });
              setHistoryVersion(version => version + 1);
              operation.setStatus('Текст сохранён в истории с пометкой об устаревшем контексте.');
            })}>Сохранить только текст ответа</button>
          </div> : <><ImportReview preview={preview} /><button className="primary-button" onClick={() => void apply()}>Применить предложения</button></>}
        </>}
        {raw.trim() && <button className="text-button mentor-raw-download" onClick={() => downloadText('mentor-response.json', raw)}>Скачать введённый ответ</button>}
      </section>
    </fieldset>
    {operation.error && <p className="mentor-error" role="alert">{operation.error}</p>}
    {operation.status && <p role="status">{operation.status}</p>}
    <MentorHistoryPanel api={api} version={historyVersion} onChange={() => setHistoryVersion(version => version + 1)} lesson={lesson} title="История синхронизации" />
  </>;
}

export function MentorDialog({ mode, onClose, onRecommendation, ...props }: Props & {
  mode: MentorMode; onClose: () => void; onRecommendation: (recommendation: MentorRecommendation | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const blockScope = mode.kind === 'ask' && mode.blockId ? blockOptions(props.lesson).find(option => option.id === mode.blockId) : undefined;
  const [kind, setKind] = useState<MentorMode['kind']>(blockScope ? lastBlockKind : mode.kind);
  const choose = (next: 'ask' | 'remark') => { lastBlockKind = next; setKind(next); };
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('[data-mentor-focus]')?.focus();
    return () => { dialog?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  // A click on the backdrop closes the dialog. Both press and release must land outside, so selecting text inside and releasing outside keeps it open.
  const pressedOutside = useRef(false);
  const outside = (event: React.MouseEvent<HTMLDialogElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return event.target === event.currentTarget && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
  };
  return <dialog ref={ref} className="mentor-dialog" aria-labelledby="mentor-title" onCancel={event => { event.preventDefault(); onClose(); }}
    onMouseDown={event => { pressedOutside.current = outside(event); }}
    onClick={event => { if (pressedOutside.current && outside(event)) onClose(); pressedOutside.current = false; }}>
    <header className="mentor-heading"><h2 id="mentor-title">{titles[kind]}</h2><button className="icon-button" aria-label="Закрыть окно наставника" onClick={onClose}><X size={20} aria-hidden="true" /></button></header>
    <div className="mentor-body">
      {(kind === 'ask' || kind === 'remark') && <p className="mentor-scope">{blockScope ? `Блок «${blockScope.label}»` : `Урок целиком: ${props.lesson.title}`}</p>}
      {blockScope && <div className="mentor-switch" role="group" aria-label="Что оставить к блоку">
        <button aria-pressed={kind === 'ask'} onClick={() => choose('ask')}>Вопрос наставнику</button>
        <button aria-pressed={kind === 'remark'} onClick={() => choose('remark')}>Замечание для редактора</button>
      </div>}
      {kind === 'ask' ? <AskMentor key="ask" {...props} blockId={mode.blockId} />
        : kind === 'remark' && blockScope ? <RemarkForm key="remark" api={props.api} lesson={props.lesson} blockId={blockScope.id} />
        : kind === 'editor' ? <LessonFeedback lesson={props.lesson} glossary={props.glossary} notes={props.drafts['lesson-notes']?.saved.value ?? ''} />
        : <SyncMentor {...props} onRecommendation={onRecommendation} />}
    </div>
  </dialog>;
}
