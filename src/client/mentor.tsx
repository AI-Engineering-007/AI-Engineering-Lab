import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Copy, X } from 'lucide-react';
import { askMentorPrompt } from '../shared/lesson-markdown';
import { blockLabel, blockRef, lessonRef, type MentorExport, type MentorFeedback, type MentorHistory, type MentorPreview, type MentorReceipt, type MentorRecommendation, type MentorSelection } from '../shared/mentor';
import type { GlossaryCatalog, Lesson } from '../shared/model';
import { Api, ApiError, bootstrap, downloadText } from './api';
import type { Draft, Learner } from './learner';
import { Prose } from './prose';

type Props = { api: Api; lesson: Lesson; glossary: GlossaryCatalog; learner: Learner; drafts: Record<string, Draft> };
export type MentorMode = { kind: 'ask' | 'sync'; blockId?: string };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить действие.';

function blockOptions(lesson: Lesson) {
  return lesson.sections.flatMap(section => section.blocks.map((block, index) => ({
    id: block.id, ref: blockRef(block.id), label: blockLabel(block, section.title, index),
  })));
}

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
  labels.set('lesson-notes', 'Личные заметки');
  labels.set('stop-note', 'Точка остановки');
  const candidates = Object.values(drafts).filter(draft => draft.saved.kind === 'text' && draft.text.trim() &&
    (selection.blockId ? draft.saved.key === selection.blockId : labels.has(draft.saved.key)));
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

function CopyText({ value, label, name, disabled = false, defaultOpen = false }: {
  value: string; label: string; name: string; disabled?: boolean; defaultOpen?: boolean;
}) {
  const [copied, setCopied] = useState<string>();
  const [open, setOpen] = useState(defaultOpen);
  const [fallback, setFallback] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (fallback) { field.current?.focus(); field.current?.select(); }
  }, [fallback]);
  return <>
    <div className="mentor-actions">
      <button className="primary-button" disabled={disabled} onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(value); setFallback(false); }
        catch { setCopied(undefined); setOpen(true); setFallback(true); }
      }}><Copy size={16} aria-hidden="true" />Копировать промпт</button>
    </div>
    {copied === value && <p role="status">Промпт скопирован.</p>}
    {fallback && <p role="status">Буфер обмена недоступен. Текст выделен ниже: скопируй его вручную или скачай файл.</p>}
    <details className="mentor-disclosure" open={open} onToggle={event => { setOpen(event.currentTarget.open); if (!event.currentTarget.open) setFallback(false); }}>
      <summary>Показать полный промпт · {value.length.toLocaleString('ru-RU')} символов</summary>
      <textarea ref={field} readOnly aria-label={label} value={value} rows={10} />
      <div className="mentor-actions"><button onClick={() => downloadText(name, value)}><ArrowDownToLine size={16} aria-hidden="true" />Скачать</button></div>
    </details>
  </>;
}

const sourceLabels: Record<MentorFeedback['source'], string> = { ask: 'Вопрос наставнику', sync: 'Синхронизация обучения', stale: 'Синхронизация, устаревший контекст' };

function scopeLabel(lesson: Lesson, scope: string) {
  if (scope === lessonRef(lesson.id)) return 'Урок целиком';
  if (scope.startsWith('value:')) return 'Личная запись';
  return blockOptions(lesson).find(option => option.ref === scope)?.label ?? scope;
}

function MentorHistoryPanel({ lesson, scope, title, version }: { lesson: Lesson; scope?: string; title: string; version: number }) {
  const [history, setHistory] = useState<MentorHistory>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const heading = useId();
  useEffect(() => {
    let alive = true;
    fetch('/api/mentor/history', { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Не удалось открыть историю.');
        const data = await response.json() as MentorHistory;
        if (alive) { setHistory(data); setError(''); }
      })
      .catch((reason: unknown) => { if (alive) setError(errorMessage(reason)); });
    return () => { alive = false; };
  }, [attempt, version]);
  const records = history?.feedback.filter(record => !scope || record.scope === scope);
  return <section className="mentor-section mentor-history" aria-labelledby={heading}>
    <h3 id={heading}>{title}</h3>
    {!history && !error && <p role="status">Загружаю историю…</p>}
    {error && <p role="alert">{error} <button className="text-button" onClick={() => setAttempt(value => value + 1)}>Повторить</button></p>}
    {history && !records?.length && <p>Сохранённых ответов здесь пока нет.</p>}
    {records && records.length > 0 && <ol className="mentor-history-list">
      {records.map(record => <li className="mentor-history-item" key={record.id}>
        <p className={`mentor-question ${record.question ? '' : 'unknown'}`}>{record.question ?? 'Вопрос неизвестен'}</p>
        <p className="mentor-history-meta">{sourceLabels[record.source]} · {scopeLabel(lesson, record.scope)} · версия контента <code>{record.contentRevision}</code> · {new Date(record.createdAt).toLocaleString('ru-RU')}</p>
        <details className="mentor-answer">
          <summary>Ответ наставника</summary>
          <Prose interactiveGlossary={false}>{record.markdown}</Prose>
        </details>
      </li>)}
    </ol>}
    {!scope && history && history.exchanges.length > 0 && <details className="mentor-disclosure">
      <summary>Экспортированные запросы · {history.exchanges.length}</summary>
      {history.exchanges.map(({ context, response, receipt }) => <details className="mentor-history-entry" key={context.requestId}>
        <summary>{receipt ? 'Ответ применён' : 'Контекст экспортирован'} · {new Date(context.timestamp).toLocaleString('ru-RU')}</summary>
        <p>{context.currentLesson.selectedBlock?.section ?? context.currentLesson.title} · версия контекста {context.baseRevision}</p>
        {receipt && <p>Квитанция <code>{receipt.responseId}</code> · новая версия {receipt.revision}</p>}
        {response && <><Prose interactiveGlossary={false}>{response.rationale}</Prose>{receipt?.recommendation && <ActionSummary recommendation={receipt.recommendation} />}</>}
        <details className="mentor-disclosure"><summary>Экспортированный JSON</summary><pre>{JSON.stringify(context, null, 2)}</pre></details>
        {response && <details className="mentor-disclosure"><summary>Сохранённый ответ</summary><pre>{JSON.stringify(response, null, 2)}</pre></details>}
      </details>)}
    </details>}
  </section>;
}

// Ask drafts live for the page session, so closing the dialog to paste into a chat does not lose the question.
const askDrafts = new Map<string, { question: string; markdown: string }>();

function AskMentor({ api, lesson, glossary, blockId }: Pick<Props, 'api' | 'lesson' | 'glossary'> & { blockId?: string }) {
  const scope = blockOptions(lesson).find(option => option.id === blockId);
  const scopeRef = scope?.ref ?? lessonRef(lesson.id);
  const [question, setQuestion] = useState(() => askDrafts.get(scopeRef)?.question ?? '');
  const [markdown, setMarkdown] = useState(() => askDrafts.get(scopeRef)?.markdown ?? '');
  const [historyVersion, setHistoryVersion] = useState(0);
  const feedbackId = useRef<string>(null);
  const operation = useOperation();
  useEffect(() => { askDrafts.set(scopeRef, { question, markdown }); }, [scopeRef, question, markdown]);
  const prompt = useMemo(() => askMentorPrompt(lesson, glossary, question, blockId), [lesson, glossary, question, blockId]);
  return <>
    <p className="mentor-scope">{scope ? `Блок «${scope.label}»` : `Урок целиком: ${lesson.title}`}</p>
    <fieldset disabled={operation.busy}>
      <label className="mentor-field">Учебный вопрос<textarea data-mentor-focus value={question} rows={3} maxLength={4000} onChange={event => { setQuestion(event.target.value); feedbackId.current = null; operation.reset(); }} /></label>
      <CopyText value={prompt} label="Полный промпт" name="ask-mentor.md" disabled={!question.trim()} />
      <details className="mentor-disclosure">
        <summary>Сохранить ответ из чата</summary>
        <label className="mentor-field">Ответ наставника<textarea value={markdown} rows={4} maxLength={50_000} onChange={event => { setMarkdown(event.target.value); feedbackId.current = null; operation.reset(); }} /></label>
        <button disabled={!question.trim() || !markdown.trim()} onClick={() => void operation.run(async () => {
          feedbackId.current ??= crypto.randomUUID();
          await api.put('/api/mentor/feedback', { id: feedbackId.current, blockId, question, markdown });
          feedbackId.current = null;
          setQuestion('');
          setMarkdown('');
          setHistoryVersion(version => version + 1);
          operation.setStatus('Вопрос и ответ сохранены в истории.');
        })}>Сохранить ответ</button>
      </details>
    </fieldset>
    {operation.error && <p className="mentor-error" role="alert">{operation.error}</p>}
    {operation.status && <p role="status">{operation.status}</p>}
    <MentorHistoryPanel version={historyVersion} lesson={lesson} scope={scopeRef} title="Вопросы и ответы" />
  </>;
}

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

function SyncMentor({ api, lesson, learner, drafts, onRecommendation }: Props & { onRecommendation: (recommendation: MentorRecommendation | null) => void }) {
  const [selection, setSelection] = useState<MentorSelection>({ question: '', answerKeys: [], includeProject: false });
  const [context, setContext] = useState<MentorExport>();
  const [raw, setRaw] = useState('');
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
    <MentorHistoryPanel version={historyVersion} lesson={lesson} title="История синхронизации" />
  </>;
}

export function MentorDialog({ mode, onClose, onRecommendation, ...props }: Props & {
  mode: MentorMode; onClose: () => void; onRecommendation: (recommendation: MentorRecommendation | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('[data-mentor-focus]')?.focus();
    return () => { dialog?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={ref} className="mentor-dialog" aria-labelledby="mentor-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="mentor-heading"><h2 id="mentor-title">{mode.kind === 'ask' ? 'Спросить наставника' : 'Синхронизация обучения'}</h2><button className="icon-button" aria-label="Закрыть окно наставника" onClick={onClose}><X size={20} aria-hidden="true" /></button></header>
    <div className="mentor-body">{mode.kind === 'ask' ? <AskMentor {...props} blockId={mode.blockId} /> : <SyncMentor {...props} onRecommendation={onRecommendation} />}</div>
  </dialog>;
}
