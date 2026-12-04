import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Store } from '../src/server/store';
import { contentHash, originalRecoveryHash, refinedRecoveryHash, trialRecoveryHash, trialRecoveryRevision } from '../src/server/content-refinement';
import { removeTestDirectory, testDirectory } from './helpers';

const opened: Store[] = [];
const directories: string[] = [];
const legacyPath = resolve('tests/fixtures/brownfield-context-recovery-1.json');
const revision3Path = resolve('tests/fixtures/brownfield-context-recovery-3.json');
const newField = 'transfer-retry-answer';
const tables = ['learner_values', 'learner_value_history', 'resume_positions', 'mentor_feedback'];
// Rows that existed before the upgrade; the new empty field is checked separately.
const learnerSnapshot = (db: DatabaseSync) => JSON.stringify(tables.map(table => db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().filter(row => row.key !== newField)));
afterEach(() => { opened.splice(0).forEach(s => s.close()); directories.splice(0).forEach(removeTestDirectory); });
function installed(seed = legacyPath, sectionId = 'core-concepts') {
  const directory = testDirectory('content-upgrade-'); directories.push(directory);
  const store = new Store(directory, seed); opened.push(store);
  const request = { key: 'interview-answer', value: 'Fixture: original learner reasoning', expectedVersion: 0, mutationId: randomUUID() };
  store.save(request);
  store.save({ ...request, key: 'lesson-notes', value: 'Fixture note with source', mutationId: randomUUID() });
  store.save({ ...request, key: 'recovery-reflection', value: 'Fixture reflection', mutationId: randomUUID() });
  store.save({ ...request, key: 'write-handoff', value: 'completed', mutationId: randomUUID() });
  store.savePosition({ sectionId, ratio: .42 });
  store.close();
  return { directory, request };
}

describe('reviewed Brownfield Context Recovery releases', () => {
  it('pins the known installed revisions and the accepted trial revision', () => {
    expect(contentHash(JSON.stringify(JSON.parse(readFileSync(legacyPath, 'utf8'))))).toBe(originalRecoveryHash);
    expect(contentHash(JSON.stringify(JSON.parse(readFileSync(revision3Path, 'utf8'))))).toBe(refinedRecoveryHash);
    expect(contentHash(JSON.stringify(JSON.parse(readFileSync('content/seed/brownfield-context-recovery.json', 'utf8'))))).toBe(trialRecoveryHash);
  });
  it('upgrades an installed revision 3 with mentor history, keeps every existing row and adds one empty field', () => {
    const { directory, request } = installed(revision3Path, 'orientation');
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    // Same shape as a real S02 installation: an Ask Mentor record tied to a block that revision 4 removes.
    const record = { id: randomUUID(), source: 'ask', scope: 'block:orientation-boundary', question: 'Fixture question', markdown: 'Fixture mentor answer', createdAt: '2026-12-03T08:00:00.000Z', contentRevision: 'brownfield-context-recovery-3' };
    db.prepare('INSERT INTO mentor_feedback VALUES (?, ?, ?, NULL)').run(record.id, 'b'.repeat(64), JSON.stringify(record));
    const before = learnerSnapshot(db); db.close();

    const upgraded = new Store(directory); opened.push(upgraded);
    expect(upgraded.lesson.revision).toBe(trialRecoveryRevision);
    expect(upgraded.contentWarning).toBeUndefined();
    const check = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(learnerSnapshot(check)).toBe(before);
    expect(check.prepare('SELECT revision, hash FROM lesson_content_history').all()).toEqual([{ revision: 'brownfield-context-recovery-3', hash: refinedRecoveryHash }]);
    expect(upgraded.values()[newField]).toMatchObject({ value: '', rowVersion: 0, updatedAt: null, contentRevision: trialRecoveryRevision });
    expect(upgraded.values()['interview-answer']).toMatchObject({ value: request.value, contentRevision: 'brownfield-context-recovery-3' });
    expect(upgraded.mentor.history().feedback.map(r => r.id)).toEqual([record.id]);
    expect(upgraded.position()).toEqual({ sectionId: 'orientation', ratio: .42 });
    check.close(); upgraded.close();

    // A second start applies nothing and keeps the new answer the learner wrote.
    const again = new Store(directory); opened.push(again);
    again.save({ key: newField, value: 'Fixture transfer answer', expectedVersion: 0, mutationId: randomUUID() });
    again.close();
    const third = new Store(directory); opened.push(third);
    expect(third.values()[newField].value).toBe('Fixture transfer answer');
    const checkAgain = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(learnerSnapshot(checkAgain)).toBe(before);
    expect(checkAgain.prepare('SELECT count(*) AS count FROM lesson_content_history').get()!.count).toBe(1);
    checkAgain.close();
  });
  it('upgrades a schema-v1 installation and preserves every learner row and old receipt byte for byte', () => {
    const { directory, request } = installed();
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    // Reproduce the actual S01 v1 storage layout, before the two refinement tables.
    db.exec('DROP TABLE lesson_content_history; DROP TABLE glossary_entries; DELETE FROM schema_migrations WHERE version=2');
    const oldReceipt = db.prepare('SELECT response_json FROM learner_value_history WHERE mutation_id=?').get(request.mutationId)!.response_json as string;
    const legacyReceipt = JSON.parse(oldReceipt); delete legacyReceipt.contentRevision;
    db.prepare('UPDATE learner_value_history SET response_json=? WHERE mutation_id=?').run(JSON.stringify(legacyReceipt), request.mutationId);
    const before = learnerSnapshot(db); db.close();
    const upgraded = new Store(directory); opened.push(upgraded);
    expect(upgraded.lesson.revision).toBe(trialRecoveryRevision);
    expect(upgraded.contentWarning).toBeUndefined();
    const check = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(learnerSnapshot(check)).toBe(before);
    expect(check.prepare('SELECT hash FROM lesson_content_history').get()!.hash).toBe(originalRecoveryHash);
    expect(upgraded.save(request)).toEqual(legacyReceipt);
    expect(learnerSnapshot(check)).toBe(before);
    check.close(); upgraded.close();
    const again = new Store(directory); opened.push(again);
    const checkAgain = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(learnerSnapshot(checkAgain)).toBe(before);
    expect(checkAgain.prepare('SELECT count(*) AS count FROM lesson_content_history').get()!.count).toBe(1);
    checkAgain.close();
    const edit = again.save({ ...request, value: 'Fixture revised answer', expectedVersion: 1, mutationId: randomUUID() });
    expect(edit.contentRevision).toBe(trialRecoveryRevision);
    expect(again.position()).toEqual({ sectionId: 'core-concepts', ratio: .42 });
  });
  it('preserves a modified runtime lesson and reports why automatic correction was skipped', () => {
    const { directory } = installed();
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    const doc = JSON.parse(db.prepare('SELECT document FROM lessons').get()!.document as string);
    doc.subtitle = 'Fixture: a custom runtime edit';
    db.prepare('UPDATE lessons SET document=?, hash=?').run(JSON.stringify(doc), contentHash(JSON.stringify(doc)));
    const before = learnerSnapshot(db); db.close();
    const store = new Store(directory); opened.push(store);
    expect(store.lesson.subtitle).toBe('Fixture: a custom runtime edit');
    expect(store.contentWarning).toContain('сохранён без замены');
    const check = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(learnerSnapshot(check)).toBe(before);
    expect(check.prepare('SELECT count(*) AS count FROM lesson_content_history').get()!.count).toBe(0); check.close();
  });
  it('does not turn a different seed edit into an automatic publication', () => {
    const { directory } = installed(revision3Path, 'orientation');
    const candidate = JSON.parse(readFileSync('content/seed/brownfield-context-recovery.json', 'utf8'));
    candidate.subtitle = 'Fixture: unreviewed candidate';
    const file = join(directory, 'candidate.json'); writeFileSync(file, JSON.stringify(candidate));
    const store = new Store(directory, file); opened.push(store);
    expect(store.lesson.revision).toBe('brownfield-context-recovery-3');
    expect(store.contentWarning).toBeTruthy();
    expect(store.values()[newField]).toBeUndefined();
  });
  it('rolls back archive, replacement and the new field when the final step fails', () => {
    const { directory } = installed(revision3Path, 'orientation');
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    const before = learnerSnapshot(db);
    db.exec(`CREATE TRIGGER fixture_fail_field BEFORE INSERT ON learner_values WHEN NEW.key = '${newField}' BEGIN SELECT RAISE(ABORT, 'fixture field failure'); END`); db.close();
    expect(() => new Store(directory)).toThrow('fixture field failure');
    const check = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(check.prepare('SELECT hash FROM lessons').get()!.hash).toBe(refinedRecoveryHash);
    expect(check.prepare('SELECT count(*) AS count FROM lesson_content_history').get()!.count).toBe(0);
    expect(check.prepare('SELECT count(*) AS count FROM learner_values WHERE key = ?').get(newField)!.count).toBe(0);
    expect(learnerSnapshot(check)).toBe(before);
    check.exec('DROP TRIGGER fixture_fail_field'); check.close();
    const recovered = new Store(directory); opened.push(recovered);
    expect(recovered.lesson.revision).toBe(trialRecoveryRevision);
  });
  it('keeps installed glossary definitions authoritative on restart', () => {
    const { directory } = installed();
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    const term = JSON.parse(db.prepare("SELECT document FROM glossary_entries WHERE id='evidence'").get()!.document as string);
    term.caveat = 'Fixture: retained runtime clarification';
    db.prepare("UPDATE glossary_entries SET document=? WHERE id='evidence'").run(JSON.stringify(term)); db.close();
    const store = new Store(directory); opened.push(store);
    expect(store.glossary.evidence.caveat).toBe('Fixture: retained runtime clarification');
  });
  it('replaces the known intermediate encoding-fault revision without touching learner rows', () => {
    const directory = testDirectory('encoding-repair-'); directories.push(directory);
    const faulty = new Store(directory, resolve('tests/fixtures/brownfield-context-recovery-2-encoding-fault.json')); opened.push(faulty); faulty.close();
    const db = new DatabaseSync(join(directory, 'lab.sqlite')); const before = learnerSnapshot(db); db.close();
    const repaired = new Store(directory); opened.push(repaired);
    expect(repaired.lesson.revision).toBe(trialRecoveryRevision);
    expect(JSON.stringify(repaired.lesson)).not.toMatch(/\?{3,}/);
    const check = new DatabaseSync(join(directory, 'lab.sqlite'));
    expect(learnerSnapshot(check)).toBe(before);
    expect(check.prepare('SELECT revision FROM lesson_content_history').get()!.revision).toBe('brownfield-context-recovery-2'); check.close();
  });
});
