import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { initialValues, lessonSchema } from '../src/shared/model';

const source = JSON.parse(readFileSync('content/seed/brownfield-context-recovery.json', 'utf8'));
describe('S01 content contract', () => {
  it('keeps UTF-8 text intact in current content and UI source', () => {
    expect(JSON.stringify(source)).not.toMatch(/\?{3,}|\uFFFD/);
    expect(readFileSync('src/client/main.tsx', 'utf8')).not.toMatch(/\?{3,}|\uFFFD/);
  });
  it('has a complete self-contained lesson and explicit hypothetical example', () => {
    const lesson = lessonSchema.parse(source);
    expect(lesson.objective.length).toBeGreaterThan(30);
    expect(lesson.careerRelevance.length).toBeGreaterThan(100);
    const example = lesson.sections.find(s => s.id === 'engineering-example')!;
    expect(JSON.stringify(example)).toContain('Гипотетический учебный пример');
    expect(initialValues(lesson).filter(v => v.kind === 'text').every(v => v.value === '')).toBe(true);
  });
  it('rejects duplicate IDs, unknown blocks and learner state in content', () => {
    const duplicate = structuredClone(source); duplicate.sections[1].id = duplicate.sections[0].id;
    expect(lessonSchema.safeParse(duplicate).success).toBe(false);
    expect(lessonSchema.safeParse({ ...source, completed: true }).success).toBe(false);
    const executable = structuredClone(source); executable.sections[0].blocks[0].type = 'javascript';
    expect(lessonSchema.safeParse(executable).success).toBe(false);
  });
});
