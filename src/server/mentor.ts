import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  blockLabel, blockRef, lessonRef, mentorLearningGoal, mentorResponseSchema, mentorRules, valueRef,
  type exportSchema, type freeFeedbackSchema, type remarkSchema, type MentorContext, type MentorExport, type MentorFeedback,
  type MentorHistory, type MentorPreview, type MentorReceipt, type MentorRecommendation, type MentorResponse,
  type MentorSelection, type MentorTarget, type NextAction,
} from '../shared/mentor.js';
import { exerciseResultKey, type GlossaryCatalog, type LearnerValue, type Lesson } from '../shared/model.js';
import { StoreError } from './store-error.js';

export const mentorMigration = `
CREATE TABLE mentor_workspace (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
  instance_epoch TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision >= 0)
);
CREATE TABLE mentor_requests (
  id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, snapshot_json TEXT NOT NULL
);
CREATE TABLE mentor_imports (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE REFERENCES mentor_requests(id),
  fingerprint TEXT NOT NULL, response_json TEXT NOT NULL, receipt_json TEXT NOT NULL,
  revision INTEGER NOT NULL UNIQUE, recommendation_json TEXT
);
CREATE TABLE mentor_feedback (
  id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, record_json TEXT NOT NULL,
  response_id TEXT REFERENCES mentor_imports(id)
);
CREATE TRIGGER mentor_value_revision AFTER UPDATE OF row_version ON learner_values
WHEN NEW.row_version <> OLD.row_version
BEGIN
  UPDATE mentor_workspace SET revision = revision + 1 WHERE singleton = 1;
END;
CREATE TRIGGER mentor_content_revision AFTER UPDATE OF revision, hash ON lessons
WHEN NEW.revision <> OLD.revision OR NEW.hash <> OLD.hash
BEGIN
  UPDATE mentor_workspace SET revision = revision + 1 WHERE singleton = 1;
END;`;

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const parse = <T>(value: string): T => JSON.parse(value) as T;
export const responseSchemaJson = JSON.stringify(z.toJSONSchema(mentorResponseSchema), null, 2);
const responseInstructions = [
  'Верни один JSON-объект по приложенной схеме. Повтори requestId, instanceEpoch и baseRevision из контекста. Создай новый UUID для responseId, сохрани его при повторной отправке того же ответа.',
  'Используй уникальные opId внутри ответа. Для feedback.add укажи scope из ref урока, блока или личной записи. Массив operations может быть пустым: reply всё равно сохранится как обратная связь.',
  'В evidenceRefs указывай только ref из answers. В basisRefs можно также ссылаться на урок, блоки и статусы заданий. Если оснований нет, используй пустой массив.',
  'Цели nextAction: continue_task → block типа exercise, read_block → block, answer_question → block типа open-question, review_evidence → ref включённой непустой записи блока evidence, ask_mentor → ref урока или блока либо без цели.',
  'При continue_task выбери задание со статусом not_started или in_progress. Если подходящей цели нет, опусти nextAction.',
];

function pack(context: MentorContext): MentorExport {
  const prompt = [
    '# Синхронизация обучения', ...context.mentorRules, ...responseInstructions,
    '## Учебный контекст', JSON.stringify(context, null, 2),
    '## Схема ответа', responseSchemaJson,
  ].join('\n\n');
  return { context, fingerprint: hash(context), prompt, schema: responseSchemaJson };
}

// The sync goal is what the learner asked in that exchange. Records saved before this change have no question.
const syncQuestion = (context: MentorContext) => context.userQuestion.trim() || undefined;

function invalid(code: string, message: string): never { throw new StoreError(400, code, message); }
function conflict(code: string, message: string): never { throw new StoreError(409, code, message); }
const staleMessage = 'Учебные данные изменились после экспорта. Подготовь новый контекст и запроси новый ответ.';

type RequestRow = { fingerprint: string; snapshot_json: string };
type ImportRow = { fingerprint: string; receipt_json: string };

function readResponse(raw: string): MentorResponse {
  const json = raw.trim().match(/^```json[ \t]*\r?\n([\s\S]*?)\r?\n```$/i)?.[1] ?? raw;
  let value: unknown;
  try { value = JSON.parse(json); }
  catch { return invalid('invalid_response_json', 'Вставь один JSON-объект. Можно использовать одну внешнюю ограду json.'); }
  const result = mentorResponseSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue.path.length ? issue.path.join('.') : 'ответ';
    const detail = issue.code === 'unrecognized_keys' ? 'лишние поля' : 'проверь тип, длину и допустимые значения';
    return invalid('invalid_response_schema', `Ответ не соответствует схеме (${path}, ${detail}).`);
  }
  return result.data;
}

export class MentorStore {
  constructor(
    private db: DatabaseSync,
    private transact: <T>(fn: () => T) => T,
    private lesson: Lesson,
    private glossary: GlossaryCatalog,
    private values: () => Record<string, LearnerValue>,
  ) {}

  private workspace() {
    return this.db.prepare('SELECT instance_epoch, revision FROM mentor_workspace WHERE singleton = 1').get() as { instance_epoch: string; revision: number };
  }

  private lessonContext(blockId?: string): MentorContext['currentLesson'] {
    const targets = this.lesson.sections.flatMap(section => section.blocks.flatMap((block, index) =>
      blockId && block.id !== blockId ? [] : [{ ref: blockRef(block.id), blockId: block.id, type: block.type, label: blockLabel(block, section.title, index) }]));
    let selectedBlock: MentorContext['currentLesson']['selectedBlock'];
    if (blockId) {
      const section = this.lesson.sections.find(section => section.blocks.some(block => block.id === blockId));
      const block = section?.blocks.find(block => block.id === blockId);
      if (!section || !block) return invalid('unknown_block', 'Этот блок недоступен в текущем уроке.');
      selectedBlock = { section: section.title, block };
      if (block.type === 'glossary' && block.termIds) selectedBlock.glossary = block.termIds.map(id => this.glossary[id]);
    }
    return {
      ref: lessonRef(this.lesson.id), title: this.lesson.title, revision: this.lesson.revision, objective: this.lesson.objective, selectedBlock, targets,
      sectionSummaries: blockId ? undefined : this.lesson.sections.map(({ title, summary }) => ({ title, summary })),
    };
  }

  private sharedContext(selection: MentorSelection) {
    const currentLesson = this.lessonContext(selection.blockId);
    const available = this.values();
    const inScope = new Set(currentLesson.targets.flatMap(target => target.type === 'exercise' ? [target.blockId, exerciseResultKey(target.blockId)] : [target.blockId]));
    if (!selection.blockId) {
      inScope.add('lesson-notes');
      inScope.add('stop-note');
    }
    const answers = [...new Set(selection.answerKeys)].sort().map(key => {
      const value = available[key];
      if (!inScope.has(key) || !value || value.kind !== 'text' || !value.value.trim()) return invalid('unknown_answer', 'Выбранная запись недоступна. Проверь список включённых записей.');
      return { ref: valueRef(value), value };
    });
    const taskStates = this.lesson.sections.flatMap(section => section.blocks.flatMap(block => {
      if (block.type !== 'exercise' || !inScope.has(block.id)) return [];
      const value = available[block.id];
      return [{ ref: valueRef(value), value, objective: block.objective, expectedResult: block.artifact }];
    }));
    return {
      currentLesson, taskStates, answers, projectContext: selection.includeProject ? this.lesson.projectContext : undefined,
      userQuestion: selection.question,
    };
  }

  private context(selection: MentorSelection, requestId: string, timestamp: string): MentorContext {
    const { instance_epoch, revision } = this.workspace();
    const scoped = this.sharedContext(selection);
    return {
      schemaVersion: 'mentor-request/1', requestId, timestamp, instanceEpoch: instance_epoch, baseRevision: revision,
      learningGoal: mentorLearningGoal, mentorRules, ...scoped,
      unknowns: [
        'Уровень компетенции и время на эту сессию неизвестны. Приложение не проверяло внешний репозиторий.',
        'Личные записи включены по выбору пользователя. Отсутствие записи в пакете не означает, что работы не было.',
        ...(scoped.projectContext ? [] : ['Сведения о проекте исключены из пакета.']),
      ],
      requestedResponseFormat: 'mentor-response/1',
    };
  }

  previewExport(selection: MentorSelection): MentorExport {
    return this.transact(() => pack(this.context(selection, randomUUID(), new Date().toISOString())));
  }

  export(input: z.infer<typeof exportSchema>): MentorExport {
    return this.transact(() => {
      const exported = pack(this.context(input.selection, input.requestId, input.timestamp));
      if (exported.fingerprint !== input.fingerprint) return conflict('export_changed', 'Данные изменились после просмотра. Проверь свежий контекст перед экспортом.');
      const existing = this.request(input.requestId);
      if (existing && existing.fingerprint !== exported.fingerprint) return conflict('export_conflict', 'Этот запрос уже связан с другим контекстом.');
      if (!existing) this.db.prepare('INSERT INTO mentor_requests VALUES (?, ?, ?)').run(input.requestId, exported.fingerprint, JSON.stringify(exported.context));
      return exported;
    });
  }

  private request(id: string) {
    return this.db.prepare('SELECT fingerprint, snapshot_json FROM mentor_requests WHERE id = ?').get(id) as RequestRow | undefined;
  }

  private actionTarget(targets: MentorTarget[], context: MentorContext, action: NextAction): MentorRecommendation {
    const target = targets.find(item => item.ref === action.targetRef);
    const answer = context.answers.find(item => item.ref === action.targetRef);
    const evidence = targets.find(item => item.blockId === answer?.value.key && item.type === 'evidence');
    switch (action.kind) {
      case 'continue_task':
        if (target?.type === 'exercise' && context.taskStates.some(item => item.value.key === target.blockId && item.value.value !== 'completed')) {
          return { action, blockId: target.blockId, label: target.label };
        }
        break;
      case 'answer_question':
        if (target?.type === 'open-question') return { action, blockId: target.blockId, label: target.label };
        break;
      case 'read_block':
        if (target) return { action, blockId: target.blockId, label: target.label };
        break;
      case 'review_evidence':
        if (evidence) return { action, blockId: evidence.blockId, label: evidence.label };
        break;
      case 'ask_mentor':
        if (target) return { action, blockId: target.blockId, label: `Спросить о блоке «${target.label}»` };
        if (!action.targetRef || action.targetRef === context.currentLesson.ref) return { action, label: 'Спросить наставника' };
        break;
    }
    return invalid('invalid_action_target', 'Цель следующего действия отсутствует в контексте или не подходит для выбранного действия.');
  }

  private validate(response: MentorResponse): MentorPreview {
    const fingerprint = hash(response);
    const request = this.request(response.requestId);
    if (!request) return invalid('unknown_request', 'Запрос не найден. Проверь, что экспортировал пакет в этой установке.');
    const context = parse<MentorContext>(request.snapshot_json);
    const workspace = this.workspace();
    if (response.instanceEpoch !== context.instanceEpoch || response.instanceEpoch !== workspace.instance_epoch) return conflict('epoch_mismatch', 'Ответ относится к другой установке приложения.');
    const prior = this.db.prepare('SELECT fingerprint, receipt_json FROM mentor_imports WHERE id = ?').get(response.responseId) as ImportRow | undefined;
    if (prior) {
      if (prior.fingerprint !== fingerprint) return conflict('response_conflict', 'Этот responseId уже использован для другого ответа.');
      const receipt = parse<MentorReceipt>(prior.receipt_json);
      return { response, fingerprint, receipt, recommendation: receipt.recommendation, labels: {} };
    }
    if (this.db.prepare('SELECT 1 FROM mentor_imports WHERE request_id = ?').get(response.requestId)) return conflict('request_consumed', 'Ответ на этот запрос уже применён. Для нового ответа экспортируй новый контекст.');
    if (response.baseRevision !== context.baseRevision) return conflict('revision_mismatch', 'Версия в ответе отличается от версии экспортированного запроса.');

    const { targets } = context.currentLesson;
    const exercise = (key: string) => targets.find(item => item.type === 'exercise' && exerciseResultKey(item.blockId) === key);
    const labelForKey = (key: string) => targets.find(item => item.blockId === key)?.label ?? (exercise(key) ? `Результат · ${exercise(key)!.label}` : key === 'stop-note' ? 'Точка остановки' : 'Личные заметки');
    const labels = Object.fromEntries([
      [context.currentLesson.ref, context.currentLesson.title],
      ...targets.map(target => [target.ref, target.label]),
      ...[...context.answers, ...context.taskStates].map(({ ref, value }) => [ref, `${labelForKey(value.key)} · запись v${value.rowVersion}`]),
    ]);
    const usedRefs = [...response.evidenceRefs, ...response.findings.flatMap(item => item.basisRefs),
      ...response.operations.flatMap(op => [op.scope, ...op.evidenceRefs])];
    if (usedRefs.some(ref => !Object.hasOwn(labels, ref))) return invalid('unknown_ref', 'Ответ ссылается на данные, которых нет в экспортированном контексте.');
    const personalRefs = new Set(context.answers.map(item => item.ref));
    if ([...response.evidenceRefs, ...response.operations.flatMap(op => op.evidenceRefs)].some(ref => !personalRefs.has(ref))) {
      return invalid('unknown_ref', 'В evidenceRefs допустимы только ссылки на включённые личные записи.');
    }
    const scopes = new Set([context.currentLesson.ref, ...targets.map(target => target.ref), ...personalRefs]);
    if (response.operations.some(op => !scopes.has(op.scope))) return invalid('unknown_ref', 'Обратную связь можно привязать к уроку, блоку или личной записи.');
    if (new Set(response.operations.map(op => op.opId)).size !== response.operations.length) return invalid('duplicate_operation', 'Идентификаторы opId внутри ответа должны быть уникальными.');
    const recommendation = response.nextAction ? this.actionTarget(targets, context, response.nextAction) : null;
    let stale: string | undefined;
    if (workspace.revision !== context.baseRevision) {
      const current = this.values();
      const changed = [...context.answers, ...context.taskStates].filter(({ value }) => current[value.key]?.rowVersion !== value.rowVersion);
      const changedLabels = changed.map(({ value }) => labelForKey(value.key));
      if (this.lesson.revision !== context.currentLesson.revision) changedLabels.unshift('редакция урока');
      stale = changedLabels.length ? `${staleMessage} Изменилось в пакете: ${changedLabels.join(', ')}.` : staleMessage;
    }
    return { response, fingerprint, recommendation, labels, stale };
  }

  previewImport(raw: string) { return this.transact(() => this.validate(readResponse(raw))); }

  apply(raw: string, fingerprint: string): MentorReceipt {
    const response = readResponse(raw);
    return this.transact(() => {
      const preview = this.validate(response);
      if (preview.fingerprint !== fingerprint) return conflict('preview_changed', 'Ответ изменился после просмотра. Проверь предложения ещё раз.');
      if (preview.receipt) return preview.receipt;
      if (preview.stale) return conflict('stale_response', preview.stale);
      const context = parse<MentorContext>(this.request(response.requestId)!.snapshot_json);
      const receipt: MentorReceipt = {
        responseId: response.responseId, requestId: response.requestId, appliedAt: new Date().toISOString(),
        revision: response.baseRevision + 1, feedbackCount: response.operations.length + 1, recommendation: preview.recommendation,
      };
      this.db.prepare('INSERT INTO mentor_imports VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        response.responseId, response.requestId, fingerprint, JSON.stringify(response), JSON.stringify(receipt), receipt.revision,
        preview.recommendation ? JSON.stringify(preview.recommendation) : null,
      );
      const scope = context.currentLesson.selectedBlock ? blockRef(context.currentLesson.selectedBlock.block.id) : context.currentLesson.ref;
      const entries = [{ scope, markdown: response.reply }, ...response.operations];
      for (const entry of entries) {
        this.writeFeedback({
          id: randomUUID(), source: 'sync', scope: entry.scope, markdown: entry.markdown, question: syncQuestion(context),
          createdAt: receipt.appliedAt, contentRevision: context.currentLesson.revision,
        }, fingerprint, response.responseId);
      }
      this.db.prepare('UPDATE mentor_workspace SET revision = ? WHERE singleton = 1').run(receipt.revision);
      return receipt;
    });
  }

  private existingFeedback(id: string, fingerprint: string) {
    const row = this.db.prepare('SELECT fingerprint, record_json FROM mentor_feedback WHERE id = ?').get(id) as { fingerprint: string; record_json: string } | undefined;
    if (!row) return undefined;
    if (row.fingerprint !== fingerprint) return conflict('feedback_conflict', 'Этот идентификатор уже использован для другой записи.');
    return parse<MentorFeedback>(row.record_json);
  }

  private writeFeedback(record: MentorFeedback, fingerprint: string, responseId?: string) {
    this.db.prepare('INSERT INTO mentor_feedback VALUES (?, ?, ?, ?)').run(record.id, fingerprint, JSON.stringify(record), responseId ?? null);
    return record;
  }

  // Saves an Ask question, optionally with its answer. A later call with the same id attaches the answer once.
  saveAsk(input: z.infer<typeof freeFeedbackSchema>) {
    return this.transact(() => {
      const fingerprint = hash(['ask', input]);
      const context = this.lessonContext(input.blockId);
      const scope = context.targets.length === 1 && input.blockId ? context.targets[0].ref : context.ref;
      const row = this.db.prepare('SELECT fingerprint, record_json FROM mentor_feedback WHERE id = ?').get(input.id) as { fingerprint: string; record_json: string } | undefined;
      if (!row) {
        const now = new Date().toISOString();
        return this.writeFeedback({
          id: input.id, source: 'ask', scope, question: input.question, createdAt: now, contentRevision: context.revision,
          ...(input.markdown ? { markdown: input.markdown, answeredAt: now } : {}),
        }, fingerprint);
      }
      const record = parse<MentorFeedback>(row.record_json);
      if (row.fingerprint === fingerprint) return record;
      if (record.source !== 'ask' || record.question !== input.question || record.scope !== scope) return conflict('feedback_conflict', 'Этот идентификатор уже использован для другой записи.');
      if (!input.markdown || record.markdown === input.markdown) return record;
      if (record.markdown) return conflict('answer_exists', 'К этому вопросу уже сохранён другой ответ.');
      const answered = { ...record, markdown: input.markdown, answeredAt: new Date().toISOString() };
      this.db.prepare('UPDATE mentor_feedback SET fingerprint = ?, record_json = ? WHERE id = ?').run(fingerprint, JSON.stringify(answered), input.id);
      return answered;
    });
  }

  // Saves a remark for the editor. Repeating the same request returns the same record.
  saveRemark(input: z.infer<typeof remarkSchema>) {
    return this.transact(() => {
      const fingerprint = hash(['remark', input]);
      const old = this.existingFeedback(input.id, fingerprint);
      if (old) return old;
      const context = this.lessonContext(input.blockId);
      const scope = context.targets.length === 1 && input.blockId ? context.targets[0].ref : context.ref;
      return this.writeFeedback({ id: input.id, source: 'remark', scope, remark: input.text, createdAt: new Date().toISOString(), contentRevision: context.revision }, fingerprint);
    });
  }

  // Only the learner's own Ask questions and remarks can be deleted. Sync feedback stays linked to its import receipt.
  deleteOwn(id: string) {
    return this.transact(() => {
      const row = this.db.prepare('SELECT record_json FROM mentor_feedback WHERE id = ?').get(id) as { record_json: string } | undefined;
      if (!row) return { id, deleted: false };
      if (!['ask', 'remark'].includes(parse<MentorFeedback>(row.record_json).source)) return conflict('feedback_not_deletable', 'Удалить можно только свой вопрос наставнику или замечание. Записи синхронизации связаны с квитанцией импорта.');
      this.db.prepare('DELETE FROM mentor_feedback WHERE id = ?').run(id);
      return { id, deleted: true };
    });
  }

  saveStale(raw: string) {
    const response = readResponse(raw);
    return this.transact(() => {
      const fingerprint = hash(['stale', response]);
      const id = `stale:${response.responseId}`;
      const old = this.existingFeedback(id, fingerprint);
      if (old) return old;
      const preview = this.validate(response);
      if (!preview.stale) return conflict('feedback_requires_stale', 'Эта команда сохраняет только текст устаревшего ответа.');
      const context = parse<MentorContext>(this.request(response.requestId)!.snapshot_json);
      const selected = context.currentLesson.selectedBlock;
      return this.writeFeedback({
        id, source: 'stale', scope: selected ? blockRef(selected.block.id) : context.currentLesson.ref,
        markdown: response.reply, question: syncQuestion(context), createdAt: new Date().toISOString(), contentRevision: context.currentLesson.revision,
      }, fingerprint);
    });
  }

  recommendation(): MentorRecommendation | null {
    const row = this.db.prepare('SELECT recommendation_json FROM mentor_imports WHERE recommendation_json IS NOT NULL ORDER BY revision DESC LIMIT 1').get() as { recommendation_json: string } | undefined;
    return row ? parse<MentorRecommendation>(row.recommendation_json) : null;
  }

  history(): MentorHistory {
    const feedback = this.db.prepare('SELECT record_json FROM mentor_feedback ORDER BY rowid DESC').all() as { record_json: string }[];
    const exchanges = this.db.prepare(`
      SELECT snapshot_json, response_json, receipt_json
      FROM mentor_requests LEFT JOIN mentor_imports ON mentor_imports.request_id = mentor_requests.id
      ORDER BY mentor_requests.rowid DESC`).all() as { snapshot_json: string; response_json: string | null; receipt_json: string | null }[];
    return {
      feedback: feedback.map(row => parse<MentorFeedback>(row.record_json)),
      exchanges: exchanges.map(row => ({
        context: parse<MentorContext>(row.snapshot_json),
        response: row.response_json ? parse<MentorResponse>(row.response_json) : undefined,
        receipt: row.receipt_json ? parse<MentorReceipt>(row.receipt_json) : undefined,
      })),
    };
  }
}
