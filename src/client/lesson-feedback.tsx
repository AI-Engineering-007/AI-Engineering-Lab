import { useEffect, useMemo, useState } from 'react';
import { editorRequestPrompt } from '../shared/lesson-markdown';
import { lessonRef, type MentorFeedback } from '../shared/mentor';
import type { GlossaryCatalog, Lesson } from '../shared/model';
import { blockOptions, CopyText, scopeBlockId, scopeLabel, useMentorHistory } from './mentor-common';

// The comment and excluded questions survive closing the dialog while the page is open.
const draft = { comment: '', excluded: new Set<string>() };

/**
 * Builds the editor request from the installed lesson, the agreed content guidelines and the learner's own signals:
 * Ask Mentor questions with saved answers (all selected by default, each can be excluded) and an optional comment.
 * Exercise answers, notes, task states and the project summary are never part of it.
 */
export function LessonFeedback({ lesson, glossary }: { lesson: Lesson; glossary: GlossaryCatalog }) {
  const { history, error, retry } = useMentorHistory(0);
  const [comment, setComment] = useState(draft.comment);
  const [excluded, setExcluded] = useState(() => new Set(draft.excluded));
  const [principles, setPrinciples] = useState<string>();
  useEffect(() => {
    let alive = true;
    // The agreed guidelines are loaded only when this dialog opens.
    void import('../../docs/product/content-guidelines.md?raw').then(module => { if (alive) setPrinciples(module.default); });
    return () => { alive = false; };
  }, []);
  useEffect(() => { draft.comment = comment; draft.excluded = excluded; }, [comment, excluded]);

  const questions = useMemo(() => {
    const options = blockOptions(lesson);
    const order = new Map<string, number>([[lessonRef(lesson.id), -1], ...options.map((option, index) => [option.ref, index] as const)]);
    return (history?.feedback ?? [])
      .filter((record): record is MentorFeedback & { question: string } => record.source === 'ask' && Boolean(record.question) && order.has(record.scope))
      .sort((a, b) => order.get(a.scope)! - order.get(b.scope)! || a.createdAt.localeCompare(b.createdAt));
  }, [history, lesson]);
  const selected = useMemo(() => questions.filter(record => !excluded.has(record.id)), [questions, excluded]);
  const prompt = useMemo(() => principles === undefined || !history ? '' : editorRequestPrompt(lesson, glossary, principles, {
    comment, questions: selected.map(record => ({ blockId: scopeBlockId(record.scope), question: record.question, answer: record.markdown, contentRevision: record.contentRevision })),
  }), [principles, history, lesson, glossary, comment, selected]);
  const toggle = (id: string, include: boolean) => setExcluded(current => {
    const next = new Set(current);
    if (include) next.delete(id); else next.add(id);
    return next;
  });

  return <>
    <label className="mentor-field">Что не сработало в уроке (необязательно)<textarea data-mentor-focus value={comment} rows={3} maxLength={4000} placeholder="Например: потерял нить в разборе примера" onChange={event => setComment(event.target.value)} /></label>
    <details className="mentor-section mentor-history">
      <summary><h3>Вопросы по ходу урока{history && <span className="mentor-history-count"> ({questions.length})</span>}</h3></summary>
      {!history && !error && <p role="status">Загружаю вопросы…</p>}
      {error && <p role="alert">{error} <button className="text-button" onClick={retry}>Повторить</button></p>}
      {history && !questions.length && <p>Сохранённых вопросов к этому уроку пока нет.</p>}
      {questions.length > 0 && <>
        <p className="mentor-history-meta">Выбрано {selected.length} из {questions.length}. Ответы на задания и заметки не передаются.</p>
        <ul className="mentor-picks">
          {questions.map(record => <li key={record.id}>
            <label className="mentor-check">
              <input type="checkbox" checked={!excluded.has(record.id)} onChange={event => toggle(record.id, event.target.checked)} />
              <span><span className="mentor-pick-question">{record.question}</span>
                <span className="mentor-history-meta">{scopeLabel(lesson, record.scope)} · {record.markdown ? 'с ответом наставника' : 'без ответа'}</span></span>
            </label>
          </li>)}
        </ul>
      </>}
    </details>
    {prompt
      ? <CopyText value={prompt} label="Полный запрос" name={`${lesson.id}-editor-request.md`} />
      : !error && <p role="status">Готовлю запрос…</p>}
  </>;
}
