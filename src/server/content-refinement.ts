import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { initialValues, lessonSchema, type Lesson } from '../shared/model.js';

export const originalRecoveryHash = '407592a4ffe56060d95056c7c76fcb58f86259f9564e3b973884b631bb2341f9';
export const encodingFaultRecoveryHash = '722c04e56a87c328becfa11c7c49fbb482a7d0c72dbeda85dd954c976a1bc796';
export const refinedRecoveryHash = '899939ef0a8905c04ddafeb6284db2548dcc843c56a6913d2d416599ec783b09';
export const contentHash = (document: string) => createHash('sha256').update(document).digest('hex');
export type InstalledContent = { id: string; revision: string; document: string; hash: string };

// One reviewed release correction. This is deliberately not a generic publication API.
// The caller owns BEGIN IMMEDIATE; content archive and replacement commit together.
export function refineRecoveryContent(db: DatabaseSync, current: InstalledContent, candidate?: Lesson): string | undefined {
  if (current.revision === 'brownfield-context-recovery-3') return;
  const document = candidate && JSON.stringify(candidate);
  const knownBase = (current.revision === 'brownfield-context-recovery-1' && current.hash === originalRecoveryHash) || (current.revision === 'brownfield-context-recovery-2' && current.hash === encodingFaultRecoveryHash);
  if (current.id !== 'brownfield-context-recovery' || !knownBase || !document || contentHash(document) !== refinedRecoveryHash) {
    return 'Установленный урок сохранён без замены: он отличается от известной версии или пакет исправления изменён. Нужна отдельная проверка контента.';
  }
  const previous = lessonSchema.parse(JSON.parse(current.document));
  const fields = (lesson: Lesson) => initialValues(lesson).map(v => [v.key, v.kind]).sort(([a], [b]) => a.localeCompare(b));
  if (JSON.stringify(fields(previous)) !== JSON.stringify(fields(candidate!)) || previous.objective !== candidate!.objective || previous.id !== candidate!.id || previous.sections.map(s => s.id).join() !== candidate!.sections.map(s => s.id).join()) throw new Error('Исправление меняет учебную цель, поля ответов или разделы.');
  const candidateBlocks = new Map(candidate!.sections.flatMap(s => s.blocks).map(b => [b.id, b.type]));
  if (previous.sections.flatMap(s => s.blocks).some(b => candidateBlocks.get(b.id) !== b.type)) throw new Error('Исправление меняет идентичность существующего блока.');
  for (const block of candidate!.sections.flatMap(s => s.blocks)) if (block.type === 'glossary') for (const id of block.termIds ?? []) {
    if (!db.prepare('SELECT 1 FROM glossary_entries WHERE id = ?').get(id)) throw new Error('Исправление ссылается на отсутствующий термин.');
  }
  db.prepare('INSERT INTO lesson_content_history (lesson_id, revision, document, hash, archived_at) VALUES (?, ?, ?, ?, ?)').run(current.id, current.revision, current.document, current.hash, new Date().toISOString());
  const result = db.prepare('UPDATE lessons SET revision = ?, document = ?, hash = ? WHERE id = ? AND hash = ?').run(candidate!.revision, document, refinedRecoveryHash, current.id, current.hash);
  if (result.changes !== 1) throw new Error('Установленная версия изменилась во время исправления.');
}
