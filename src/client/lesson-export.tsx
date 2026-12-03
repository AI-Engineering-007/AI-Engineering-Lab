import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ClipboardCopy, PencilLine } from 'lucide-react';
import { editorRequestPrompt, lessonMarkdown } from '../shared/lesson-markdown';
import type { GlossaryCatalog, Lesson } from '../shared/model';
import { downloadText } from './api';

type Kind = 'lesson' | 'editor';
type Result = { kind: Kind; text: string; copied: boolean };
const copiedLabels: Record<Kind, string> = { lesson: 'Урок скопирован в Markdown', editor: 'Запрос на редактуру скопирован' };

// Both exports read the lesson installed in SQLite (it arrives with bootstrap) and never take learner values.
export function LessonExportActions({ lesson, glossary }: { lesson: Lesson; glossary: GlossaryCatalog }) {
  const [result, setResult] = useState<Result>();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (result && !result.copied) { field.current?.focus(); field.current?.select(); }
  }, [result]);
  const copy = async (kind: Kind) => {
    // The agreed content guidelines are loaded only for the editor request.
    const text = kind === 'lesson' ? lessonMarkdown(lesson, glossary) : editorRequestPrompt(lesson, glossary, (await import('../../docs/product/content-guidelines.md?raw')).default);
    try { await navigator.clipboard.writeText(text); setResult({ kind, text, copied: true }); }
    catch { setResult({ kind, text, copied: false }); }
  };
  const fileName = result?.kind === 'editor' ? `${lesson.id}-editor-request.md` : `${lesson.id}.md`;
  return <div className="lesson-export">
    <div className="lesson-export-actions">
      <button className="text-button" onClick={() => void copy('lesson')}><ClipboardCopy size={15} aria-hidden="true" />Копировать урок</button>
      <button className="text-button" onClick={() => void copy('editor')}><PencilLine size={15} aria-hidden="true" />Подготовить запрос на редактуру</button>
    </div>
    {result && <div className="lesson-export-result">
      <p role="status">{result.copied
        ? `${copiedLabels[result.kind]} · ${result.text.length.toLocaleString('ru-RU')} символов. Личные ответы и заметки не включены.`
        : 'Буфер обмена недоступен. Текст выделен ниже: скопируй его вручную или скачай файл.'}</p>
      <details open={!result.copied}>
        <summary>Показать текст</summary>
        <textarea ref={field} readOnly aria-label={result.kind === 'editor' ? 'Запрос на редактуру' : 'Урок в Markdown'} value={result.text} rows={8} />
      </details>
      <button className="text-button" onClick={() => downloadText(fileName, result.text)}><ArrowDownToLine size={15} aria-hidden="true" />Скачать .md</button>
    </div>}
  </div>;
}
