import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { initialValues, lessonSchema, type Lesson } from '../shared/model.js';

export const originalRecoveryHash = '407592a4ffe56060d95056c7c76fcb58f86259f9564e3b973884b631bb2341f9';
export const encodingFaultRecoveryHash = '722c04e56a87c328becfa11c7c49fbb482a7d0c72dbeda85dd954c976a1bc796';
export const refinedRecoveryHash = '899939ef0a8905c04ddafeb6284db2548dcc843c56a6913d2d416599ec783b09';
// Revision 4 is the Brownfield Context Recovery draft accepted for a practical trial (ENGI-4).
export const trialRecoveryRevision = 'brownfield-context-recovery-4';
export const trialRecoveryHash = '4efa105f61d18cc2201d43f2c7e5513b9f9bce02af5aaea3a5ff0a5483651c02';
export const contentHash = (document: string) => createHash('sha256').update(document).digest('hex');
export type InstalledContent = { id: string; revision: string; document: string; hash: string };

// Installed revisions that may be replaced by the trial revision. Anything else stays as is.
const knownBases: Record<string, string> = {
  'brownfield-context-recovery-1': originalRecoveryHash,
  'brownfield-context-recovery-2': encodingFaultRecoveryHash,
  'brownfield-context-recovery-3': refinedRecoveryHash,
};
// Fields that are new in revision 4. Every other field keeps its key, kind and saved value.
const newTrialFields = ['transfer-retry-answer'];

// One reviewed content release. This is deliberately not a generic publication API.
// The caller owns BEGIN IMMEDIATE; archive, replacement and new empty fields commit together.
export function refineRecoveryContent(db: DatabaseSync, current: InstalledContent, candidate?: Lesson): string | undefined {
  if (current.revision === trialRecoveryRevision && current.hash === trialRecoveryHash) return;
  const document = candidate && JSON.stringify(candidate);
  const knownBase = current.id === 'brownfield-context-recovery' && knownBases[current.revision] === current.hash;
  if (!knownBase || !candidate || !document || contentHash(document) !== trialRecoveryHash) {
    return 'Установленный урок сохранён без замены: он отличается от известной версии или пакет исправления изменён. Нужна отдельная проверка контента.';
  }
  const previous = lessonSchema.parse(JSON.parse(current.document));
  if (previous.id !== candidate.id) throw new Error('Исправление меняет идентификатор урока.');
  const before = new Map(initialValues(previous).map(v => [v.key, v.kind]));
  const after = new Map(initialValues(candidate).map(v => [v.key, v]));
  for (const [key, kind] of before) if (after.get(key)?.kind !== kind) throw new Error('Исправление удаляет или меняет поле ответа.');
  const added = [...after.keys()].filter(key => !before.has(key));
  if (added.join() !== newTrialFields.join()) throw new Error('Исправление добавляет непроверенные поля ответов.');
  // A block ID that survives must keep its type; new content gets new IDs.
  const candidateBlocks = new Map(candidate.sections.flatMap(s => s.blocks).map(b => [b.id, b.type]));
  if (previous.sections.flatMap(s => s.blocks).some(b => candidateBlocks.has(b.id) && candidateBlocks.get(b.id) !== b.type)) throw new Error('Исправление меняет тип существующего блока.');
  for (const block of candidate.sections.flatMap(s => s.blocks)) if (block.type === 'glossary') for (const id of block.termIds ?? []) {
    if (!db.prepare('SELECT 1 FROM glossary_entries WHERE id = ?').get(id)) throw new Error('Исправление ссылается на отсутствующий термин.');
  }
  db.prepare('INSERT INTO lesson_content_history (lesson_id, revision, document, hash, archived_at) VALUES (?, ?, ?, ?, ?)').run(current.id, current.revision, current.document, current.hash, new Date().toISOString());
  const result = db.prepare('UPDATE lessons SET revision = ?, document = ?, hash = ? WHERE id = ? AND hash = ?').run(candidate.revision, document, trialRecoveryHash, current.id, current.hash);
  if (result.changes !== 1) throw new Error('Установленная версия изменилась во время исправления.');
  for (const key of added) {
    const field = after.get(key)!;
    db.prepare('INSERT INTO learner_values (key, lesson_id, kind, value, content_revision) VALUES (?, ?, ?, ?, ?)').run(field.key, candidate.id, field.kind, field.value, candidate.revision);
  }
}
