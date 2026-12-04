import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/server/app';
import { Store } from '../src/server/store';
import { blockRef, mentorResponseSchema, type MentorContext, type MentorResponse, type MentorSelection } from '../src/shared/mentor';
import { removeTestDirectory, testDirectory } from './helpers';

const origin = 'http://127.0.0.1:4317';
const host = '127.0.0.1:4317';
const selection: MentorSelection = { blockId: 'interview-answer', question: 'Как обосновать вывод?', answerKeys: [], includeProject: false };
let dir: string;
let store: Store;
let app: Awaited<ReturnType<typeof createApp>>;
let token: string;
beforeEach(async () => {
  dir = testDirectory('mentor-');
  store = new Store(dir);
  app = await createApp({ store, origin });
  token = (await app.inject({ url: '/api/bootstrap', headers: { host } })).json().csrfToken as string;
});
afterEach(async () => { await app.close(); removeTestDirectory(dir); });

function request(input = selection) {
  const { context, fingerprint } = store.mentor.previewExport(input);
  return store.mentor.export({ selection: input, requestId: context.requestId, timestamp: context.timestamp, fingerprint });
}

function reply(context: MentorContext): MentorResponse {
  return {
    schemaVersion: 'mentor-response/1', responseId: randomUUID(), requestId: context.requestId, instanceEpoch: context.instanceEpoch,
    baseRevision: context.baseRevision, reply: 'Раздели **утверждение** и проверку.', rationale: 'Так видно основание вывода.',
    findings: [{ text: 'Вопрос проверяет ход рассуждения.', basisRefs: [blockRef('interview-answer')] }], unknowns: [], evidenceRefs: [],
    operations: [{ type: 'feedback.add', opId: 'one', scope: blockRef('interview-answer'), markdown: 'Назови одну проверку.', rationale: 'Это делает ответ проверяемым.', evidenceRefs: [] }],
    nextAction: { kind: 'answer_question', targetRef: blockRef('interview-answer'), objective: 'Обосновать свой вывод', reason: 'Есть вопрос на интервью', expectedResult: 'Ответ из двух предложений' },
  };
}

const put = (route: string, payload: Record<string, unknown>, override = {}) => app.inject({
  method: 'PUT', url: `/api/mentor/${route}`, headers: { host, origin, 'content-type': 'application/json', 'x-csrf-token': token, ...override }, payload,
});
const save = (key = 'interview-answer', value = 'PRIVATE_FIXTURE', expectedVersion = 0) => store.save({ key, value, expectedVersion, mutationId: randomUUID() });

it('exports real saved data only when selected, and previews without writing history', () => {
  save();
  const preview = store.mentor.previewExport({ ...selection, answerKeys: ['interview-answer'], includeProject: true });
  expect(preview.context.currentLesson.selectedBlock?.block.id).toBe('interview-answer');
  expect(preview.context.answers[0].ref).toBe('value:interview-answer:1');
  expect(preview.prompt).toContain('PRIVATE_FIXTURE');
  expect(preview.prompt).toContain('HetmanInvest');
  expect(store.mentor.history().exchanges).toHaveLength(0);
  const redacted = request();
  const snapshot = store.mentor.history().exchanges[0].context;
  expect(snapshot).toEqual(redacted.context);
  expect(snapshot.answers).toEqual([]);
  expect(snapshot).not.toHaveProperty('projectContext');
  for (const data of [redacted.prompt, JSON.stringify(snapshot)]) {
    expect(data).not.toMatch(/PRIVATE_FIXTURE|value:interview-answer:1|HetmanInvest/);
  }
  expect(redacted.prompt).toContain(redacted.schema);
  expect(() => store.mentor.export({ selection, requestId: preview.context.requestId, timestamp: preview.context.timestamp, fingerprint: preview.fingerprint })).toThrow(/после просмотра/);
});

it('keeps the emitted JSON Schema in agreement with the runtime parser for S02 fixtures', () => {
  const require = createRequire(import.meta.url);
  const fastifyRequire = createRequire(require.resolve('fastify/package.json'));
  const compilerRequire = createRequire(fastifyRequire.resolve('@fastify/ajv-compiler/package.json'));
  const Ajv = compilerRequire('ajv/dist/2020').default as new (options: object) => {
    addFormat(name: string, definition: RegExp): void;
    compile(schema: object): (input: unknown) => boolean;
  };
  const exported = request();
  const validator = new Ajv({ strict: false });
  validator.addFormat('uuid', /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i);
  const validate = validator.compile(JSON.parse(exported.schema) as object);
  const good = reply(exported.context);
  const withoutAction = { ...good };
  delete withoutAction.nextAction;
  for (const document of [good, withoutAction, { ...good, reply: '🌱'.repeat(50_000) },
    { ...good, operations: [], nextAction: { kind: 'ask_mentor', objective: 'Цель', reason: 'Причина', expectedResult: 'Результат' } }]) {
    expect(validate(document)).toBe(true);
    expect(mentorResponseSchema.safeParse(document).success).toBe(true);
  }
  for (const document of [
    { ...good, schemaVersion: 'mentor-response/2' },
    { ...good, reply: ' \n ' }, { ...good, reply: '🌱'.repeat(50_001) }, { ...good, baseRevision: String(good.baseRevision) },
    { ...good, nextAction: { ...good.nextAction, kind: 'start_lesson' } },
    { ...good, nextAction: { ...good.nextAction, completed: true } },
    { ...good, findings: [{ ...good.findings[0], authority: 'trusted' }] },
    { ...good, operations: [{ ...good.operations[0], type: 'assessment.propose' }] },
    { ...good, operations: [{ ...good.operations[0], authority: 'trusted' }] },
    { ...good, override: true },
  ]) {
    expect(validate(document)).toBe(false);
    expect(mentorResponseSchema.safeParse(document).success).toBe(false);
  }
});

it('validates at preview and apply, returns the same receipt on semantic retry and consumes the request once', async () => {
  save();
  const before = store.values();
  const exported = request({ ...selection, answerKeys: ['interview-answer'] });
  const response = reply(exported.context);
  const raw = JSON.stringify(response);
  expect((await put('preview', { raw }, { 'x-csrf-token': 'wrong' })).statusCode).toBe(403);
  expect((await put('preview', { raw }, { origin: 'https://other.invalid' })).statusCode).toBe(403);
  expect((await put('preview', { raw: 'x'.repeat(2 * 1024 * 1024) })).statusCode).toBe(413);
  expect((await put('preview', { raw: `Текст перед JSON\n${raw}` })).json().code).toBe('invalid_response_json');
  const preview = (await put('preview', { raw: ['```json', raw, '```'].join('\n') })).json();
  expect(preview.response.nextAction.targetRef).toBe(blockRef('interview-answer'));
  expect(store.mentor.history().feedback).toHaveLength(0);
  expect((await put('apply', { raw: JSON.stringify({ ...response, reply: 'Другой ответ' }), fingerprint: preview.fingerprint })).json().code).toBe('preview_changed');
  const applied = await put('apply', { raw, fingerprint: preview.fingerprint });
  expect(applied.statusCode).toBe(200);
  expect(store.mentor.history().feedback).toHaveLength(2);
  expect(store.mentor.history().feedback.map(record => record.question)).toEqual([selection.question, selection.question]);
  expect(store.values()).toEqual(before);
  save('stop-note', 'Другая запись');
  const reordered = JSON.stringify(Object.fromEntries(Object.entries(response).reverse()), null, 2);
  expect((await put('apply', { raw: reordered, fingerprint: preview.fingerprint })).json()).toEqual(applied.json());
  expect((await put('preview', { raw: JSON.stringify({ ...response, reply: 'Другой текст при том же ID' }) })).json().code).toBe('response_conflict');
  expect((await put('preview', { raw: JSON.stringify({ ...response, responseId: randomUUID() }) })).json().code).toBe('request_consumed');
  expect(store.mentor.history().feedback).toHaveLength(2);
  expect(store.mentor.recommendation()?.action.reason).toBe(response.nextAction?.reason);
});

it('rejects shifted epochs, revisions and out-of-scope targets or references without writes', async () => {
  const exported = request();
  const response = reply(exported.context);
  for (const [invalid, code] of [
    [{ ...response, instanceEpoch: randomUUID() }, 'epoch_mismatch'],
    [{ ...response, baseRevision: response.baseRevision + 1 }, 'revision_mismatch'],
    [{ ...response, requestId: randomUUID() }, 'unknown_request'],
    [{ ...response, evidenceRefs: ['value:interview-answer:0'] }, 'unknown_ref'],
    [{ ...response, operations: [response.operations[0], response.operations[0]] }, 'duplicate_operation'],
    [{ ...response, nextAction: { ...response.nextAction, kind: 'continue_task' } }, 'invalid_action_target'],
    [{ ...response, operations: [{ type: 'project_change.propose' }] }, 'invalid_response_schema'],
  ] as const) {
    expect((await put('preview', { raw: JSON.stringify(invalid) })).json().code).toBe(code);
  }
  expect(store.mentor.history().feedback).toEqual([]);
  expect(store.mentor.recommendation()).toBeNull();
});

it('marks a response stale at Apply time and stores its reply only by a separate explicit request', async () => {
  save();
  const { context } = request({ ...selection, answerKeys: ['interview-answer'] });
  const response = reply(context);
  const raw = JSON.stringify(response);
  const { fingerprint } = store.mentor.previewImport(raw);
  store.savePosition({ sectionId: 'mental-model', ratio: .3 });
  expect(store.mentor.previewImport(raw).stale).toBeUndefined();
  save('interview-answer', 'Новый ответ', 1);
  expect((await put('apply', { raw, fingerprint })).json().code).toBe('stale_response');
  expect(store.mentor.previewImport(raw).stale).toContain('Изменилось в пакете');
  expect(store.mentor.history().feedback).toHaveLength(0);
  const saved = await put('stale-feedback', { raw });
  expect(saved.json()).toMatchObject({ source: 'stale', markdown: response.reply, question: selection.question });
  expect((await put('stale-feedback', { raw })).json()).toEqual(saved.json());
  expect(store.mentor.history().feedback).toHaveLength(1);
  expect(store.mentor.history().exchanges[0].receipt).toBeUndefined();
  expect(store.mentor.recommendation()).toBeNull();
  expect(store.values()['interview-answer'].value).toBe('Новый ответ');
});

it('rolls back feedback, recommendation, receipt and revision on a failure immediately before commit', () => {
  const { context } = request();
  const raw = JSON.stringify(reply(context));
  const { fingerprint } = store.mentor.previewImport(raw);
  const probe = new DatabaseSync(join(dir, 'lab.sqlite'));
  try {
    probe.exec(`CREATE TRIGGER test_mentor_failure BEFORE UPDATE OF revision ON mentor_workspace BEGIN SELECT RAISE(ABORT, 'fixture failure'); END`);
    expect(() => store.mentor.apply(raw, fingerprint)).toThrow('fixture failure');
    expect(store.mentor.history().feedback).toHaveLength(0);
    expect(store.mentor.history().exchanges[0].receipt).toBeUndefined();
    expect(store.mentor.recommendation()).toBeNull();
    expect(store.mentor.previewExport(selection).context.baseRevision).toBe(context.baseRevision);
    probe.exec('DROP TRIGGER test_mentor_failure');
    expect(store.mentor.apply(raw, fingerprint).revision).toBe(context.baseRevision + 1);
  } finally { probe.close(); }
});

it('migrates an S01 database without rewriting learner values, receipts or resume, and reopens S02 history', () => {
  const mutation = { key: 'interview-answer', value: 'Существующий ответ S01', expectedVersion: 0, mutationId: randomUUID() };
  const first = store.save(mutation);
  save('lesson-notes', 'Существующая заметка S01');
  const task = Object.values(store.values()).find(value => value.kind === 'task')!;
  save(task.key, 'completed', task.rowVersion);
  const values = store.values();
  const position = store.savePosition({ sectionId: 'mental-model', ratio: 0.4 });
  store.close();
  const db = new DatabaseSync(join(dir, 'lab.sqlite'));
  db.exec(`
    DROP TRIGGER mentor_value_revision; DROP TRIGGER mentor_content_revision;
    DROP TABLE mentor_feedback; DROP TABLE mentor_imports; DROP TABLE mentor_requests; DROP TABLE mentor_workspace;
    DELETE FROM schema_migrations WHERE version=3;
  `);
  db.close();
  store = new Store(dir);
  expect(store.values()).toEqual(values);
  expect(store.save(mutation)).toEqual(first);
  expect(store.position()).toEqual(position);
  const { context } = request();
  expect(context.baseRevision).toBe(0);
  const ask = { id: randomUUID(), blockId: selection.blockId, question: selection.question, markdown: 'Обычный **ответ**' };
  expect(store.mentor.saveAsk(ask)).toEqual(store.mentor.saveAsk(ask));
  expect(store.mentor.previewExport(selection).context.baseRevision).toBe(context.baseRevision);
  const raw = JSON.stringify(reply(context));
  const preview = store.mentor.previewImport(raw);
  const receipt = store.mentor.apply(raw, preview.fingerprint);
  store.close();
  store = new Store(dir);
  try {
    expect(store.values()).toEqual(values);
    expect(store.position()).toEqual(position);
    const reopened = store.mentor.previewExport(selection).context;
    expect(reopened.instanceEpoch).toBe(context.instanceEpoch);
    expect(reopened.baseRevision).toBe(receipt.revision);
    expect(store.mentor.recommendation()).toEqual(receipt.recommendation);
    expect(store.mentor.history().feedback).toHaveLength(3);
    expect(store.mentor.apply(raw, preview.fingerprint)).toEqual(receipt);
  } finally { store.close(); }
});

it('saves an Ask question on copy and attaches the mentor answer to it exactly once', async () => {
  const question = { id: randomUUID(), blockId: 'interview-answer', question: 'Как обосновать вывод?' };
  const saved = await put('feedback', question);
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({ source: 'ask', scope: blockRef('interview-answer'), question: question.question });
  expect(saved.json()).not.toHaveProperty('markdown');
  expect((await put('feedback', question)).json()).toEqual(saved.json());
  const answered = await put('feedback', { ...question, markdown: 'Назови источник.' });
  expect(answered.json()).toMatchObject({ ...saved.json(), markdown: 'Назови источник.' });
  expect((await put('feedback', { ...question, markdown: 'Назови источник.' })).json()).toEqual(answered.json());
  expect((await put('feedback', question)).json()).toEqual(answered.json());
  expect((await put('feedback', { ...question, markdown: 'Другой ответ.' })).json().code).toBe('answer_exists');
  expect((await put('feedback', { ...question, question: 'Другой вопрос' })).json().code).toBe('feedback_conflict');
  expect((await put('feedback', { id: question.id, question: question.question })).json().code).toBe('feedback_conflict');
  expect(store.mentor.history().feedback).toEqual([answered.json()]);
  expect(store.values()['interview-answer'].rowVersion).toBe(0);
});

it('deletes only the learner’s own Ask question, idempotently and behind CSRF', async () => {
  const question = { id: randomUUID(), blockId: 'interview-answer', question: 'Удаляемый вопрос', markdown: 'Ответ.' };
  await put('feedback', question);
  const remove = (id: string, override = {}) => app.inject({
    method: 'DELETE', url: `/api/mentor/feedback/${id}`, headers: { host, origin, 'content-type': 'application/json', 'x-csrf-token': token, ...override }, payload: {},
  });
  expect((await remove(question.id, { 'x-csrf-token': 'wrong' })).statusCode).toBe(403);
  expect(store.mentor.history().feedback).toHaveLength(1);
  expect((await remove(question.id)).json()).toEqual({ id: question.id, deleted: true });
  expect((await remove(question.id)).json()).toEqual({ id: question.id, deleted: false });
  expect((await remove('not-a-uuid')).statusCode).toBe(400);
  expect(store.mentor.history().feedback).toEqual([]);
  const { context } = request();
  const raw = JSON.stringify(reply(context));
  store.mentor.apply(raw, store.mentor.previewImport(raw).fingerprint);
  const synced = store.mentor.history().feedback[0];
  const refused = await remove(synced.id);
  expect(refused.statusCode).toBe(409);
  expect(refused.json().code).toBe('feedback_not_deletable');
  expect(store.mentor.history().feedback).toHaveLength(2);
});

it('saves a remark for the editor once per id, keeps it apart from questions and lets the learner delete it', async () => {
  const remark = { id: randomUUID(), blockId: 'return-after-break', text: 'Непонятно, к чему пример.' };
  const saved = await put('remarks', remark);
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({ source: 'remark', scope: blockRef('return-after-break'), remark: remark.text, contentRevision: store.lesson.revision });
  expect(saved.json()).not.toHaveProperty('question');
  expect((await put('remarks', remark)).json()).toEqual(saved.json());
  expect((await put('remarks', { ...remark, text: 'Другой текст' })).json().code).toBe('feedback_conflict');
  expect((await put('remarks', { ...remark, id: randomUUID(), text: '   ' })).statusCode).toBe(400);
  expect((await put('remarks', { ...remark, id: randomUUID(), blockId: 'no-such-block' })).json().code).toBe('unknown_block');
  expect((await put('remarks', remark, { 'x-csrf-token': 'wrong' })).statusCode).toBe(403);
  expect(store.mentor.history().feedback).toEqual([saved.json()]);
  const removed = await app.inject({ method: 'DELETE', url: `/api/mentor/feedback/${remark.id}`, headers: { host, origin, 'content-type': 'application/json', 'x-csrf-token': token }, payload: {} });
  expect(removed.json()).toEqual({ id: remark.id, deleted: true });
  expect(store.mentor.history().feedback).toEqual([]);
  expect(store.values()['lesson-notes'].rowVersion).toBe(0);
});
