import { test as base, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { removeTestDirectory, testDirectory } from '../helpers';
import { Store } from '../../src/server/store';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

type Lab = { url: string; restart: () => Promise<void> };
export const test = base.extend<{ lab: Lab; labSeed: 'current' | 'legacy' | 'question-less-feedback' | 'revision-3' | 'revision-4' }>({
  labSeed: ['current', { option: true }],
  lab: async ({ browserName, labSeed }, use) => {
    if (browserName !== 'chromium') throw new Error('S01 browser verification currently targets Chromium.');
    const directory = testDirectory('browser-');
    if (labSeed === 'legacy') {
      const store = new Store(directory, resolve('tests/fixtures/brownfield-context-recovery-1.json'));
      store.save({ key: 'interview-answer', value: 'Fixture answer saved before refinement', expectedVersion: 0, mutationId: randomUUID() });
      store.save({ key: 'lesson-notes', value: 'Fixture note saved before refinement', expectedVersion: 0, mutationId: randomUUID() });
      store.savePosition({ sectionId: 'mental-model', ratio: .2 });
      store.close();
    }
    if (labSeed === 'revision-3') {
      // An S02 installation of revision 3 with own answers, a task state and an Ask Mentor record.
      const store = new Store(directory, resolve('tests/fixtures/brownfield-context-recovery-3.json'));
      store.save({ key: 'knowledge-answer', value: 'Fixture answer about Evidence saved on revision 3', expectedVersion: 0, mutationId: randomUUID() });
      store.save({ key: 'obtain-summary', value: 'not_started', expectedVersion: 0, mutationId: randomUUID() });
      store.savePosition({ sectionId: 'orientation', ratio: .6 });
      store.close();
      const db = new DatabaseSync(resolve(directory, 'lab.sqlite'));
      const record = { id: randomUUID(), source: 'ask', scope: 'block:orientation-boundary', question: 'Fixture question about the boundary callout', markdown: 'Fixture mentor answer', createdAt: '2026-12-03T08:00:00.000Z', contentRevision: 'brownfield-context-recovery-3' };
      db.prepare('INSERT INTO mentor_feedback VALUES (?, ?, ?, NULL)').run(record.id, 'c'.repeat(64), JSON.stringify(record));
      db.close();
    }
    if (labSeed === 'revision-4') {
      // The trial installation from ENGI-4: every task marked, own answers, a reading position and an Ask Mentor record.
      const store = new Store(directory, resolve('tests/fixtures/brownfield-context-recovery-4.json'));
      store.save({ key: 'knowledge-answer', value: 'Fixture answer saved on revision 4', expectedVersion: 0, mutationId: randomUUID() });
      store.save({ key: 'transfer-retry-answer', value: 'Fixture transfer answer saved on revision 4', expectedVersion: 0, mutationId: randomUUID() });
      for (const key of ['obtain-summary', 'cross-check-claims', 'write-handoff']) store.save({ key, value: 'completed', expectedVersion: 0, mutationId: randomUUID() });
      store.savePosition({ sectionId: 'assessment', ratio: .3 });
      store.close();
      const db = new DatabaseSync(resolve(directory, 'lab.sqlite'));
      const record = { id: randomUUID(), source: 'ask', scope: 'block:mastery-criteria', question: 'Fixture question about the mastery criteria', markdown: 'Fixture mentor answer', createdAt: '2026-12-04T08:00:00.000Z', contentRevision: 'brownfield-context-recovery-4' };
      db.prepare('INSERT INTO mentor_feedback VALUES (?, ?, ?, NULL)').run(record.id, 'e'.repeat(64), JSON.stringify(record));
      db.close();
    }
    if (labSeed === 'question-less-feedback') {
      // Feedback saved by S02 before questions were stored with sync replies.
      new Store(directory).close();
      const db = new DatabaseSync(resolve(directory, 'lab.sqlite'));
      const record = { id: randomUUID(), source: 'sync', scope: 'block:interview-answer', markdown: 'Сохранённый **ответ** без вопроса.', createdAt: '2026-12-02T10:00:00.000Z', contentRevision: 'brownfield-context-recovery-3' };
      db.prepare('INSERT INTO mentor_feedback VALUES (?, ?, ?, NULL)').run(record.id, 'a'.repeat(64), JSON.stringify(record));
      db.close();
    }
    const reservation = createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening');
    const address = reservation.address(); if (!address || typeof address === 'string') throw new Error('No test port');
    const port = address.port; await new Promise<void>(resolve => reservation.close(() => resolve()));
    const url = `http://127.0.0.1:${port}`;
    let child: ChildProcess;
    let output = '';
    const start = async () => {
      child = spawn(process.execPath, ['dist/server/index.js'], { cwd: process.cwd(), env: { ...process.env, LAB_PORT: String(port), LAB_HOST: '127.0.0.1', LAB_DATA_DIR: directory }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      child.stdout?.on('data', chunk => { output += String(chunk); }); child.stderr?.on('data', chunk => { output += String(chunk); });
      for (let attempt = 0; attempt < 100; attempt++) {
        if (child.exitCode !== null) throw new Error(`Test server exited: ${output}`);
        try { const response = await fetch(`${url}/api/health`); if (response.ok) return; } catch { /* Wait for this owned test server. */ }
        await delay(100);
      }
      throw new Error(`Test server did not start: ${output}`);
    };
    const stop = async () => { if (child && child.exitCode === null) { const exited = once(child, 'exit'); child.kill('SIGTERM'); await exited; } };
    try { await start(); await use({ url, restart: async () => { await stop(); await start(); } }); }
    finally { await stop(); removeTestDirectory(directory); }
  },
});
export { expect };
