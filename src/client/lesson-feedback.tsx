import { useEffect, useMemo, useState } from 'react';
import { editorRequestPrompt } from '../shared/lesson-markdown';
import { lessonRef, type MentorFeedback } from '../shared/mentor';
import type { GlossaryCatalog, Lesson } from '../shared/model';
import { blockOptions, CopyText, scopeBlockId, scopeLabel, useMentorHistory } from './mentor-common';

// The comment, excluded records and the notes choice survive closing the dialog while the page is open.
const draft = { comment: '', excluded: new Set<string>(), includeNotes: false };

type Item = MentorFeedback & { text: string };

function Picks({ title, records, excluded, toggle, loading, empty, meta }: {
  title: string; records: Item[]; excluded: Set<string>; toggle: (id: string, include: boolean) => void;
  loading: boolean; empty: string; meta: (record: Item) => string;
}) {
  const selected = records.filter(record => !excluded.has(record.id)).length;
  return <details className="mentor-section mentor-history">
    <summary><h3>{title}{!loading && <span className="mentor-history-count"> ({records.length})</span>}</h3></summary>
    {!loading && !records.length && <p>{empty}</p>}
    {records.length > 0 && <>
      <p className="mentor-history-meta">Выбрано {selected} из {records.length}. Ответы на задания не передаются.</p>
      <ul className="mentor-picks">
        {records.map(record => <li key={record.id}>
          <label className="mentor-check">
            <input type="checkbox" checked={!excluded.has(record.id)} onChange={event => toggle(record.id, event.target.checked)} />
            <span><span className="mentor-pick-question">{record.text}</span>
              <span className="mentor-history-meta">{meta(record)}</span></span>
          </label>
        </li>)}
      </ul>
    </>}
  </details>;
}

/**
 * Builds the editor request from the installed lesson, the agreed content guidelines and the learner's own signals:
 * remarks for the editor and Ask Mentor questions with saved answers (all selected by default, each can be excluded),
 * an optional comment and, only on request, the notes from the former «Личные заметки» field.
 * Exercise answers, task states and the project summary are never part of it.
 */
export function LessonFeedback({ lesson, glossary, notes }: { lesson: Lesson; glossary: GlossaryCatalog; notes: string }) {
  const { history, error, retry } = useMentorHistory(0);
  const [comment, setComment] = useState(draft.comment);
  const [excluded, setExcluded] = useState(() => new Set(draft.excluded));
  const [includeNotes, setIncludeNotes] = useState(draft.includeNotes);
  const [principles, setPrinciples] = useState<string>();
  useEffect(() => {
    let alive = true;
    // The agreed guidelines are loaded only when this dialog opens.
    void import('../../docs/product/content-guidelines.md?raw').then(module => { if (alive) setPrinciples(module.default); });
    return () => { alive = false; };
  }, []);
  useEffect(() => { draft.comment = comment; draft.excluded = excluded; draft.includeNotes = includeNotes; }, [comment, excluded, includeNotes]);

  const { questions, remarks } = useMemo(() => {
    const options = blockOptions(lesson);
    const order = new Map<string, number>([[lessonRef(lesson.id), -1], ...options.map((option, index) => [option.ref, index] as const)]);
    const own = (source: MentorFeedback['source'], text: (record: MentorFeedback) => string | undefined) => (history?.feedback ?? [])
      .flatMap(record => { const value = text(record); return record.source === source && value && order.has(record.scope) ? [{ ...record, text: value }] : []; })
      .sort((a, b) => order.get(a.scope)! - order.get(b.scope)! || a.createdAt.localeCompare(b.createdAt));
    return { questions: own('ask', record => record.question), remarks: own('remark', record => record.remark) };
  }, [history, lesson]);
  const selectedQuestions = useMemo(() => questions.filter(record => !excluded.has(record.id)), [questions, excluded]);
  const selectedRemarks = useMemo(() => remarks.filter(record => !excluded.has(record.id)), [remarks, excluded]);
  const notesText = notes.trim();
  const prompt = useMemo(() => principles === undefined || !history ? '' : editorRequestPrompt(lesson, glossary, principles, {
    comment,
    questions: selectedQuestions.map(record => ({ blockId: scopeBlockId(record.scope), question: record.text, answer: record.markdown, contentRevision: record.contentRevision })),
    remarks: selectedRemarks.map(record => ({ blockId: scopeBlockId(record.scope), text: record.text, contentRevision: record.contentRevision })),
    notes: includeNotes ? notesText : undefined,
  }), [principles, history, lesson, glossary, comment, selectedQuestions, selectedRemarks, includeNotes, notesText]);
  const toggle = (id: string, include: boolean) => setExcluded(current => {
    const next = new Set(current);
    if (include) next.delete(id); else next.add(id);
    return next;
  });

  return <>
    <label className="mentor-field">Что не сработало в уроке (необязательно)<textarea data-mentor-focus value={comment} rows={3} maxLength={4000} placeholder="Например: потерял нить в разборе примера" onChange={event => setComment(event.target.value)} /></label>
    {!history && !error && <p role="status">Загружаю замечания и вопросы…</p>}
    {error && <p role="alert">{error} <button className="text-button" onClick={retry}>Повторить</button></p>}
    <Picks title="Замечания к блокам" records={remarks} excluded={excluded} toggle={toggle} loading={!history}
      empty="Замечаний пока нет. Их можно оставить у любого блока урока через иконку сообщения." meta={record => scopeLabel(lesson, record.scope)} />
    <Picks title="Вопросы по ходу урока" records={questions} excluded={excluded} toggle={toggle} loading={!history}
      empty="Сохранённых вопросов к этому уроку пока нет." meta={record => `${scopeLabel(lesson, record.scope)} · ${record.markdown ? 'с ответом наставника' : 'без ответа'}`} />
    {notesText && <details className="mentor-section mentor-history">
      <summary><h3>Прежние личные заметки</h3></summary>
      <p className="mentor-history-meta">Раздела «Личные заметки» в уроке больше нет. Твой текст сохранён и по умолчанию в запрос не входит.</p>
      <label className="mentor-check"><input type="checkbox" checked={includeNotes} onChange={event => setIncludeNotes(event.target.checked)} />Добавить заметки в запрос</label>
      <p className="mentor-notes">{notesText}</p>
    </details>}
    {prompt
      ? <CopyText value={prompt} label="Полный запрос" name={`${lesson.id}-editor-request.md`} />
      : !error && <p role="status">Готовлю запрос…</p>}
  </>;
}
