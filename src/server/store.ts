import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync, closeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { exerciseResultKey, glossaryCatalogSchema, glossaryTermSchema, initialValues, lessonSchema, type GlossaryCatalog, type LearnerValue, type Lesson, type Position } from '../shared/model.js';
import { contentHash, refineRecoveryContent, type InstalledContent } from './content-refinement.js';
import { mentorMigration, MentorStore } from './mentor.js';
import { StoreError } from './store-error.js';

export { StoreError };

const migration = `
CREATE TABLE lessons (
  id TEXT PRIMARY KEY, revision TEXT NOT NULL, document TEXT NOT NULL, hash TEXT NOT NULL
);
CREATE TABLE learner_values (
  key TEXT PRIMARY KEY, lesson_id TEXT NOT NULL REFERENCES lessons(id),
  kind TEXT NOT NULL CHECK(kind IN ('text','task')), value TEXT NOT NULL,
  content_revision TEXT NOT NULL, row_version INTEGER NOT NULL DEFAULT 0 CHECK(row_version >= 0), updated_at TEXT
);
CREATE TABLE learner_value_history (
  mutation_id TEXT PRIMARY KEY, key TEXT NOT NULL REFERENCES learner_values(key),
  request_hash TEXT NOT NULL, response_json TEXT NOT NULL
);
CREATE TABLE resume_positions (
  lesson_id TEXT PRIMARY KEY REFERENCES lessons(id), section_id TEXT NOT NULL,
  ratio REAL NOT NULL CHECK(ratio >= 0 AND ratio <= 1)
);`;

const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const refinementMigration = `
CREATE TABLE glossary_entries (id TEXT PRIMARY KEY, document TEXT NOT NULL);
CREATE TABLE lesson_content_history (
  lesson_id TEXT NOT NULL REFERENCES lessons(id), revision TEXT NOT NULL,
  document TEXT NOT NULL, hash TEXT NOT NULL, archived_at TEXT NOT NULL,
  PRIMARY KEY (lesson_id, revision)
);`;
type ValueRow = { key: string; kind: 'text' | 'task'; value: string; content_revision: string; row_version: number; updated_at: string | null };
const fromRow = (r: ValueRow): LearnerValue => ({ key: r.key, kind: r.kind, value: r.value, rowVersion: r.row_version, updatedAt: r.updated_at, contentRevision: r.content_revision });

function acquireLock(directory: string): () => void {
  const path = join(directory, 'server.lock');
  const owner = JSON.stringify({ pid: process.pid, token: randomUUID() });
  let descriptor: number | undefined;
  try { descriptor = openSync(path, 'wx'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  if (descriptor === undefined) {
    let previous: { pid: number };
    try { previous = JSON.parse(readFileSync(path, 'utf8')) as { pid: number }; }
    catch (readError) { throw new Error('Не удалось прочитать server.lock. Проверь, что другой экземпляр остановлен.', { cause: readError }); }
    if (!Number.isInteger(previous.pid) || previous.pid <= 0) throw new Error('Некорректный server.lock; автоматическая замена запрещена.');
    try { process.kill(previous.pid, 0); }
    catch (processError) {
      if ((processError as NodeJS.ErrnoException).code === 'ESRCH') {
        // Only this known lock file is removed after checking that its owner exited.
        unlinkSync(path);
        return acquireLock(directory);
      }
    }
    throw new Error('Этот data directory уже открыт другим экземпляром приложения.');
  }
  try { writeFileSync(descriptor, owner, 'utf8'); } finally { closeSync(descriptor); }
  return () => { if (readFileSync(path, 'utf8') === owner) unlinkSync(path); };
}

export class Store {
  private db!: DatabaseSync;
  private releaseLock: () => void;
  readonly lesson: Lesson;
  readonly glossary: GlossaryCatalog;
  readonly contentWarning?: string;
  readonly mentor: MentorStore;
  private closed = false;

  constructor(directory: string, seedPath = resolve('content/seed/brownfield-context-recovery.json')) {
    const dataDirectory = resolve(directory);
    mkdirSync(dataDirectory, { recursive: true });
    this.releaseLock = acquireLock(dataDirectory);
    try {
      this.db = new DatabaseSync(join(dataDirectory, 'lab.sqlite'));
      this.db.exec('PRAGMA foreign_keys = ON');
      this.db.exec('PRAGMA journal_mode = WAL');
      this.db.exec('PRAGMA synchronous = FULL');
      this.db.exec('PRAGMA busy_timeout = 1500');
      this.db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL)');
      const versions = this.db.prepare('SELECT version, checksum FROM schema_migrations').all() as { version: number; checksum: string }[];
      if (versions.some(v => v.version > 3)) throw new Error('Database создана более новой версией приложения; запись запрещена.');
      if (versions.some(v => v.version === 1 && v.checksum !== sha(migration))) throw new Error('Checksum migration не совпадает.');
      if (!versions.some(v => v.version === 1)) this.transact(() => {
        this.db.exec(migration);
        this.db.prepare('INSERT INTO schema_migrations VALUES (1, ?)').run(sha(migration));
      });
      if (versions.some(v => v.version === 2 && v.checksum !== sha(refinementMigration))) throw new Error('Checksum migration не совпадает.');
      if (!versions.some(v => v.version === 2)) this.transact(() => {
        this.db.exec(refinementMigration);
        this.db.prepare('INSERT INTO schema_migrations VALUES (2, ?)').run(sha(refinementMigration));
      });
      if (versions.some(v => v.version === 3 && v.checksum !== sha(mentorMigration))) throw new Error('Checksum migration не совпадает.');
      if (!versions.some(v => v.version === 3)) this.transact(() => {
        this.db.exec(mentorMigration);
        this.db.prepare('INSERT INTO mentor_workspace VALUES (1, ?, 0)').run(randomUUID());
        this.db.prepare('INSERT INTO schema_migrations VALUES (3, ?)').run(sha(mentorMigration));
      });
      const needsCatalog = this.db.prepare('SELECT count(*) AS count FROM glossary_entries').get()?.count === 0;
      const catalog = needsCatalog ? glossaryCatalogSchema.parse(JSON.parse(readFileSync(resolve('content/seed/glossary.json'), 'utf8'))) : undefined;
      let candidate: Lesson | undefined;
      try { candidate = lessonSchema.parse(JSON.parse(readFileSync(seedPath, 'utf8'))); }
      catch { /* An invalid authoring file must not replace an installed lesson. */ }
      this.contentWarning = this.transact(() => {
        for (const term of catalog?.terms ?? []) this.db.prepare('INSERT OR IGNORE INTO glossary_entries VALUES (?, ?)').run(term.id, JSON.stringify(term));
        const existing = this.db.prepare('SELECT * FROM lessons LIMIT 1').get() as InstalledContent | undefined;
        if (existing) {
          if (contentHash(existing.document) !== existing.hash) throw new Error('Content checksum не совпадает.');
          return refineRecoveryContent(this.db, existing, candidate);
        }
        if (!candidate) throw new Error('Исходный урок не прошёл проверку формата.');
        for (const block of candidate.sections.flatMap(s => s.blocks)) if (block.type === 'glossary') for (const id of block.termIds ?? []) {
          if (!this.db.prepare('SELECT 1 FROM glossary_entries WHERE id = ?').get(id)) throw new Error('Урок ссылается на отсутствующий термин.');
        }
        const document = JSON.stringify(candidate);
        this.db.prepare('INSERT INTO lessons VALUES (?, ?, ?, ?)').run(candidate.id, candidate.revision, document, sha(document));
        for (const field of initialValues(candidate)) this.db.prepare('INSERT INTO learner_values (key, lesson_id, kind, value, content_revision) VALUES (?, ?, ?, ?, ?)').run(field.key, candidate.id, field.kind, field.value, candidate.revision);
      });
      const stored = this.db.prepare('SELECT document, hash FROM lessons LIMIT 1').get() as { document: string; hash: string };
      if (sha(stored.document) !== stored.hash) throw new Error('Content checksum не совпадает.');
      this.lesson = lessonSchema.parse(JSON.parse(stored.document));
      // Installations made before exercise result fields existed get them empty. No other value is added or changed.
      const resultKeys = this.lesson.sections.flatMap(s => s.blocks.flatMap(b => b.type === 'exercise' ? [exerciseResultKey(b.id)] : []));
      const missing = resultKeys.filter(key => !this.db.prepare('SELECT 1 FROM learner_values WHERE key = ?').get(key));
      if (missing.length) this.transact(() => {
        for (const key of missing) this.db.prepare('INSERT INTO learner_values (key, lesson_id, kind, value, content_revision) VALUES (?, ?, ?, ?, ?)').run(key, this.lesson.id, 'text', '', this.lesson.revision);
      });
      const terms = (this.db.prepare('SELECT document FROM glossary_entries').all() as { document: string }[]).map(row => glossaryTermSchema.parse(JSON.parse(row.document)));
      this.glossary = Object.fromEntries(terms.map(term => [term.id, term]));
      for (const block of this.lesson.sections.flatMap(s => s.blocks)) if (block.type === 'glossary' && block.termIds?.some(id => !this.glossary[id])) throw new Error('Урок ссылается на отсутствующий термин.');
      if (this.db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' || this.db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Database integrity check не пройден.');
      const allowed = new Map(initialValues(this.lesson).map(v => [v.key, v.kind]));
      for (const value of Object.values(this.values())) {
        if (allowed.get(value.key) !== value.kind || (value.kind === 'task' && !['not_started', 'in_progress', 'completed'].includes(value.value))) throw new Error('Некорректное learner state.');
      }
      if (Object.keys(this.values()).length !== allowed.size) throw new Error('Learner state неполон.');
      this.mentor = new MentorStore(this.db, operation => this.transact(operation), this.lesson, this.glossary, () => this.values());
    } catch (error) {
      this.db?.close();
      this.releaseLock();
      throw error;
    }
  }

  private transact<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = operation(); this.db.exec('COMMIT'); return result; }
    catch (error) { if (this.db.isTransaction) this.db.exec('ROLLBACK'); throw error; }
  }

  values(): Record<string, LearnerValue> {
    const rows = this.db.prepare('SELECT key, kind, value, content_revision, row_version, updated_at FROM learner_values WHERE lesson_id = ?').all(this.lesson?.id ?? 'brownfield-context-recovery') as ValueRow[];
    return Object.fromEntries(rows.map(row => [row.key, fromRow(row)]));
  }

  save(input: { key: string; value: string; expectedVersion: number; mutationId: string }): LearnerValue {
    const requestHash = sha(JSON.stringify([input.key, input.value, input.expectedVersion]));
    return this.transact(() => {
      const receipt = this.db.prepare('SELECT request_hash, response_json FROM learner_value_history WHERE mutation_id = ?').get(input.mutationId) as { request_hash: string; response_json: string } | undefined;
      if (receipt) {
        if (receipt.request_hash !== requestHash) throw new StoreError(409, 'mutation_conflict', 'Этот mutation ID уже использован для другого изменения.');
        return JSON.parse(receipt.response_json) as LearnerValue;
      }
      const row = this.db.prepare('SELECT key, kind, value, content_revision, row_version, updated_at FROM learner_values WHERE key = ? AND lesson_id = ?').get(input.key, this.lesson.id) as ValueRow | undefined;
      if (!row) throw new StoreError(400, 'unknown_field', 'Такого поля в текущем уроке нет.');
      if (row.row_version !== input.expectedVersion) throw new StoreError(409, 'version_conflict', 'Запись изменилась в другой сессии.', fromRow(row));
      if (row.kind === 'task' && !['not_started', 'in_progress', 'completed'].includes(input.value)) throw new StoreError(400, 'invalid_task_status', 'Некорректный статус задания.');
      const saved: LearnerValue = { key: row.key, kind: row.kind, value: input.value, rowVersion: row.row_version + 1, updatedAt: new Date().toISOString(), contentRevision: this.lesson.revision };
      this.db.prepare('UPDATE learner_values SET value = ?, row_version = ?, updated_at = ?, content_revision = ? WHERE key = ?').run(saved.value, saved.rowVersion, saved.updatedAt, saved.contentRevision!, saved.key);
      this.db.prepare('INSERT INTO learner_value_history VALUES (?, ?, ?, ?)').run(input.mutationId, input.key, requestHash, JSON.stringify(saved));
      return saved;
    });
  }

  position(): Position | null {
    const row = this.db.prepare('SELECT section_id, ratio FROM resume_positions WHERE lesson_id = ?').get(this.lesson.id) as { section_id: string; ratio: number } | undefined;
    return row ? { sectionId: row.section_id, ratio: row.ratio } : null;
  }

  savePosition(position: Position) {
    if (!this.lesson.sections.some(s => s.id === position.sectionId)) throw new StoreError(400, 'unknown_section', 'Раздел не найден.');
    this.db.prepare('INSERT INTO resume_positions VALUES (?, ?, ?) ON CONFLICT(lesson_id) DO UPDATE SET section_id = excluded.section_id, ratio = excluded.ratio').run(this.lesson.id, position.sectionId, position.ratio);
    return position;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    try { this.db.close(); } finally { this.releaseLock(); }
  }
}
