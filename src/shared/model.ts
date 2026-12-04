import { z } from 'zod';
import type { MentorRecommendation } from './mentor.js';

const text = z.string().min(1);
const explanation = z.object({ id: text, type: z.literal('explanation'), markdown: text }).strict();
const callout = z.object({ id: text, type: z.literal('callout'), title: text, markdown: text, kind: z.enum(['takeaway', 'boundary', 'example']) }).strict();
const comparison = z.object({ id: text, type: z.literal('comparison'), caption: text, columns: z.array(text).min(2), rows: z.array(z.array(text)) }).strict();
const glossary = z.object({
  id: text, type: z.literal('glossary'), termIds: z.array(text).optional(), terms: z.array(z.object({
    term: text, expansion: z.string().optional(), explanation: text, example: text, caveat: text,
  }).strict()).optional(),
}).strict().refine(block => Boolean(block.terms) !== Boolean(block.termIds), 'Use exactly one glossary representation');
const resources = z.object({
  id: text, type: z.literal('resource'), resources: z.array(z.object({
    title: text, publisher: text, url: z.url().startsWith('https://'), why: text,
    checkedOn: text, verification: text,
  }).strict()),
}).strict();
const exercise = z.object({
  id: text, type: z.literal('exercise'), title: text, objective: text,
  instructions: text, artifact: text, criteria: z.array(text).min(1),
  initialStatus: z.enum(['not_started', 'in_progress']), provenance: text.optional(),
}).strict();
const question = z.object({ id: text, type: z.literal('open-question'), title: text, prompt: text, hint: text }).strict();
const reflection = z.object({ id: text, type: z.literal('reflection'), title: text, prompts: z.array(text).min(1) }).strict();
const evidence = z.object({ id: text, type: z.literal('evidence'), title: text, prompt: text }).strict();

export const glossaryTermSchema = z.object({
  id: text, term: text, aliases: z.array(text), expansion: text.optional(),
  explanation: text, example: text, caveat: text,
}).strict();
export const glossaryCatalogSchema = z.object({ schemaVersion: z.literal('glossary/1'), terms: z.array(glossaryTermSchema) }).strict().superRefine((catalog, ctx) => {
  const ids = catalog.terms.map(term => term.id);
  const names = catalog.terms.flatMap(term => [term.term, ...term.aliases]).map(name => name.toLowerCase());
  if (new Set(ids).size !== ids.length || new Set(names).size !== names.length) ctx.addIssue({ code: 'custom', message: 'Glossary IDs and aliases must be unique' });
});
export type GlossaryEntry = z.infer<typeof glossaryTermSchema>;
export type GlossaryCatalog = Record<string, GlossaryEntry>;

export const blockSchema = z.discriminatedUnion('type', [explanation, callout, comparison, glossary, resources, exercise, question, reflection, evidence]);
export const lessonSchema = z.object({
  schemaVersion: z.enum(['lesson-s01/1', 'lesson-s01/2']), id: text, revision: text,
  title: text, subtitle: text, objective: text, careerRelevance: text,
  outcomes: z.array(text).min(1), projectContext: text,
  sections: z.array(z.object({ id: text, title: text, summary: text, blocks: z.array(blockSchema).min(1) }).strict()).min(1),
}).strict().superRefine((lesson, ctx) => {
  const ids = [...lesson.sections.map(s => s.id), ...lesson.sections.flatMap(s => s.blocks.flatMap(b => b.type === 'exercise' ? [b.id, exerciseResultKey(b.id)] : [b.id])), 'lesson-notes', 'stop-note'];
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Lesson IDs must be unique' });
  for (const section of lesson.sections) for (const block of section.blocks) {
    if (block.type === 'glossary' && (lesson.schemaVersion === 'lesson-s01/2' ? !block.termIds : !block.terms)) ctx.addIssue({ code: 'custom', message: 'Glossary representation must match lesson schemaVersion' });
    if (block.type === 'callout' && lesson.schemaVersion === 'lesson-s01/1') ctx.addIssue({ code: 'custom', message: 'Callouts require lesson-s01/2' });
    if (block.type === 'comparison' && block.rows.some(row => row.length !== block.columns.length)) {
      ctx.addIssue({ code: 'custom', message: `Table width mismatch: ${block.id}` });
    }
  }
});

export type Lesson = z.infer<typeof lessonSchema>;
export type Block = z.infer<typeof blockSchema>;
export type TaskStatus = 'not_started' | 'in_progress' | 'completed';
export type LearnerValue = { key: string; kind: 'text' | 'task'; value: string; rowVersion: number; updatedAt: string | null; contentRevision?: string };
export type Position = { sectionId: string; ratio: number };
export type Bootstrap = { lesson: Lesson; glossary: GlossaryCatalog; contentWarning?: string; values: Record<string, LearnerValue>; position: Position | null; recommendation: MentorRecommendation | null; csrfToken: string };

export const saveValueSchema = z.object({
  key: z.string().min(1).max(100), value: z.string().max(50_000),
  expectedVersion: z.number().int().nonnegative(), mutationId: z.uuid(),
}).strict();
export const positionSchema = z.object({ sectionId: z.string().max(100), ratio: z.number().min(0).max(1) }).strict();

// The learner writes the result of an exercise right under it. The field is a text value next to the task status.
export const exerciseResultKey = (exerciseId: string) => `${exerciseId}-result`;

export function initialValues(lesson: Lesson): { key: string; kind: 'text' | 'task'; value: string }[] {
  return [
    { key: 'lesson-notes', kind: 'text', value: '' },
    { key: 'stop-note', kind: 'text', value: '' },
    ...lesson.sections.flatMap(s => s.blocks.flatMap<{ key: string; kind: 'text' | 'task'; value: string }>(b => {
      if (b.type === 'exercise') return [{ key: b.id, kind: 'task' as const, value: b.initialStatus }, { key: exerciseResultKey(b.id), kind: 'text' as const, value: '' }];
      if (b.type === 'open-question' || b.type === 'reflection' || b.type === 'evidence') return [{ key: b.id, kind: 'text' as const, value: '' }];
      return [];
    })),
  ];
}
