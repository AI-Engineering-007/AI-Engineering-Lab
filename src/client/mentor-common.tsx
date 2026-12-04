import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Copy } from 'lucide-react';
import { blockLabel, blockRef, lessonRef, type MentorHistory } from '../shared/mentor';
import type { Lesson } from '../shared/model';
import { downloadText } from './api';

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Не удалось выполнить действие.';

export function blockOptions(lesson: Lesson) {
  return lesson.sections.flatMap(section => section.blocks.map((block, index) => ({
    id: block.id, ref: blockRef(block.id), label: blockLabel(block, section.title, index),
  })));
}

export function scopeLabel(lesson: Lesson, scope: string) {
  if (scope === lessonRef(lesson.id)) return 'Урок целиком';
  if (scope.startsWith('value:')) return 'Личная запись';
  return blockOptions(lesson).find(option => option.ref === scope)?.label ?? scope;
}

export const scopeBlockId = (scope: string) => scope.startsWith('block:') ? scope.slice('block:'.length) : undefined;

/** Loads mentor history when mounted and again whenever `version` changes. The previous list stays on screen while reloading. */
export function useMentorHistory(version: number) {
  const [history, setHistory] = useState<MentorHistory>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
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
  return { history, error, retry: () => setAttempt(value => value + 1) };
}

/** Copies `value` as the main action. The full text can be opened, checked and downloaded; it opens itself when the clipboard fails. */
export function CopyText({ value, label, name, disabled = false, defaultOpen = false, onCopy }: {
  value: string; label: string; name: string; disabled?: boolean; defaultOpen?: boolean; onCopy?: () => void;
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
        onCopy?.();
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
