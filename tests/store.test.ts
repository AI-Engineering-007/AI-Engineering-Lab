import { afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { Store } from '../src/server/store';
import { removeTestDirectory, testDirectory } from './helpers';

const open: Store[] = [];
const directories: string[] = [];
function fixture() { const directory = testDirectory('store-'); directories.push(directory); const store = new Store(directory); open.push(store); return { store, directory }; }
afterEach(() => { open.splice(0).forEach(store => store.close()); directories.splice(0).forEach(removeTestDirectory); });

describe('S01 persistence and integrity', () => {
  it('seeds only known task state and empty learner entries', () => {
    const { store } = fixture();
    expect(store.values()['obtain-summary'].value).toBe('in_progress');
    expect(store.values()['cross-check-claims'].value).toBe('not_started');
    for (const value of Object.values(store.values()).filter(v => v.kind === 'text')) expect(value.value).toBe('');
    expect(store.position()).toBeNull();
    expect(store.lesson.sections).toHaveLength(8);
  });
  it('persists own answer, note, task and position after close and reopen without seed reset', () => {
    const { store, directory } = fixture();
    for (const [key, value] of [['interview-answer', 'Fixture: limited claims and provenance'], ['lesson-notes', 'Fixture: source still missing'], ['obtain-summary', 'completed']]) store.save({ key, value, expectedVersion: 0, mutationId: randomUUID() });
    store.savePosition({ sectionId: 'practice', ratio: .35 }); store.close();
    const restarted = new Store(directory); open.push(restarted);
    expect(restarted.values()['interview-answer'].value).toBe('Fixture: limited claims and provenance');
    expect(restarted.values()['lesson-notes'].value).toBe('Fixture: source still missing');
    expect(restarted.values()['obtain-summary'].value).toBe('completed');
    expect(restarted.position()).toEqual({ sectionId: 'practice', ratio: .35 });
  });
  it('rejects a stale write and preserves both the server answer and conflict data', () => {
    const { store } = fixture();
    const first = store.save({ key: 'interview-answer', value: 'Fixture A', expectedVersion: 0, mutationId: randomUUID() });
    expect(() => store.save({ key: 'interview-answer', value: 'Fixture B', expectedVersion: 0, mutationId: randomUUID() })).toThrow(expect.objectContaining({ code: 'version_conflict', current: first }));
    expect(store.values()['interview-answer'].value).toBe('Fixture A');
  });
  it('returns the original receipt on retry even after a later edit', () => {
    const { store } = fixture();
    const request = { key: 'lesson-notes', value: 'Fixture A', expectedVersion: 0, mutationId: randomUUID() };
    const first = store.save(request);
    store.save({ ...request, value: 'Fixture B', expectedVersion: 1, mutationId: randomUUID() });
    expect(store.save(request)).toEqual(first);
    expect(store.values()['lesson-notes'].value).toBe('Fixture B');
    expect(() => store.save({ ...request, value: 'different' })).toThrow(expect.objectContaining({ code: 'mutation_conflict' }));
  });
  it('rolls back the learner update if recording history fails', () => {
    const { store, directory } = fixture();
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    try {
      db.exec("CREATE TRIGGER test_fail_history BEFORE INSERT ON learner_value_history BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
      expect(() => store.save({ key: 'lesson-notes', value: 'must roll back', expectedVersion: 0, mutationId: randomUUID() })).toThrow();
      expect(store.values()['lesson-notes'].value).toBe('');
      expect(store.values()['lesson-notes'].rowVersion).toBe(0);
    } finally { db.close(); }
  });
  it('keeps earlier answer versions and treats markup as data', () => {
    const { store, directory } = fixture();
    store.save({ key: 'interview-answer', value: '<script>fixture()</script>', expectedVersion: 0, mutationId: randomUUID() });
    store.save({ key: 'interview-answer', value: 'revised fixture', expectedVersion: 1, mutationId: randomUUID() });
    const db = new DatabaseSync(join(directory, 'lab.sqlite'), { readOnly: true });
    try {
      const history = db.prepare('SELECT response_json FROM learner_value_history WHERE key = ? ORDER BY rowid').all('interview-answer') as { response_json: string }[];
      expect(history.map(row => JSON.parse(row.response_json).value)).toEqual(['<script>fixture()</script>', 'revised fixture']);
    } finally { db.close(); }
  });
  it('rejects unknown fields, invalid task states and invalid reading sections', () => {
    const { store } = fixture();
    expect(() => store.save({ key: 'confirmed-level', value: 'mastery', expectedVersion: 0, mutationId: randomUUID() })).toThrow(expect.objectContaining({ code: 'unknown_field' }));
    expect(() => store.save({ key: 'obtain-summary', value: 'mastery', expectedVersion: 0, mutationId: randomUUID() })).toThrow();
    expect(() => store.savePosition({ sectionId: '../../secrets', ratio: 0 })).toThrow();
  });
  it('blocks a second server using the same data directory', () => {
    const { directory } = fixture();
    expect(() => new Store(directory)).toThrow('другим экземпляром');
  });
  it('refuses a newer database schema and releases the failed-start lock', () => {
    const { store, directory } = fixture(); store.close();
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    db.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(999, 'fixture'); db.close();
    expect(() => new Store(directory)).toThrow('более новой');
    expect(() => new Store(directory)).toThrow('более новой');
  });
});

describe('exercise result fields', () => {
  it('adds empty result fields to an installation made before them and keeps every other value', () => {
    const { store, directory } = fixture();
    store.save({ key: 'interview-answer', value: 'Fixture answer', expectedVersion: 0, mutationId: randomUUID() });
    store.save({ key: 'recovery-evidence', value: 'Fixture evidence', expectedVersion: 0, mutationId: randomUUID() });
    store.save({ key: 'obtain-summary-result', value: 'Fixture result', expectedVersion: 0, mutationId: randomUUID() });
    const before = store.values();
    store.close();
    const db = new DatabaseSync(join(directory, 'lab.sqlite'));
    db.exec("DELETE FROM learner_value_history WHERE key LIKE '%-result'; DELETE FROM learner_values WHERE key LIKE '%-result'");
    db.close();
    const reopened = new Store(directory); open.push(reopened);
    const after = reopened.values();
    for (const key of ['obtain-summary-result', 'cross-check-claims-result', 'write-handoff-result']) expect(after[key]).toMatchObject({ kind: 'text', value: '', rowVersion: 0 });
    for (const [key, value] of Object.entries(before)) if (!key.endsWith('-result')) expect(after[key]).toEqual(value);
    expect(reopened.save({ key: 'write-handoff-result', value: 'Handoff written', expectedVersion: 0, mutationId: randomUUID() }).value).toBe('Handoff written');
  });
});
