import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { askMentorPrompt, editorRequestPrompt, lessonMarkdown } from '../src/shared/lesson-markdown';
import { learnerProfile, mentorLearningGoal, mentorRules } from '../src/shared/mentor';
import { Store } from '../src/server/store';
import { removeTestDirectory, testDirectory } from './helpers';

const principles = readFileSync(resolve('docs/product/content-guidelines.md'), 'utf8');
const projectFact = 'Кабинет инвестора работает по сообщению пользователя';
let dir: string;
let store: Store;
beforeEach(() => { dir = testDirectory('export-'); store = new Store(dir); });
afterEach(() => { store.close(); removeTestDirectory(dir); });

function saveLearnerData() {
  for (const key of ['interview-answer', 'lesson-notes', 'stop-note', 'recovery-evidence']) {
    store.save({ key, value: `PRIVATE_${key}`, expectedVersion: 0, mutationId: randomUUID() });
  }
}

it('serializes every block, term and practice detail of the installed lesson', () => {
  const { lesson, glossary } = store;
  const markdown = lessonMarkdown(lesson, glossary);
  expect(markdown).toContain(`# ${lesson.title}`);
  expect(markdown).toContain(`\`${lesson.id}\``);
  expect(markdown).toContain(`\`${lesson.revision}\``);
  expect(markdown).toContain(lesson.objective);
  for (const section of lesson.sections) {
    expect(markdown).toContain(`## ${section.title}`);
    for (const block of section.blocks) {
      expect(markdown).toContain(`<!-- block: ${block.id} -->`);
      if (block.type === 'explanation') expect(markdown).toContain(block.markdown);
      if (block.type === 'exercise') for (const text of [block.objective, block.instructions, block.artifact, ...block.criteria]) expect(markdown).toContain(text);
      if (block.type === 'open-question') for (const text of [block.prompt, block.hint]) expect(markdown).toContain(text);
      if (block.type === 'reflection') for (const text of block.prompts) expect(markdown).toContain(text);
      if (block.type === 'resource') for (const resource of block.resources) expect(markdown).toContain(resource.url);
      if (block.type === 'glossary') for (const id of block.termIds ?? []) expect(markdown).toContain(glossary[id].explanation);
    }
  }
  expect(markdown).not.toContain('## Другие термины из текста урока');
  // A catalog term used in the text but missing from the glossary block keeps its definition in an appendix.
  const withoutTerm = structuredClone(lesson);
  const glossaryBlock = withoutTerm.sections.flatMap(section => section.blocks).find(block => block.type === 'glossary');
  if (glossaryBlock?.type !== 'glossary' || !glossaryBlock.termIds) throw new Error('The installed lesson needs a glossary block');
  glossaryBlock.termIds = glossaryBlock.termIds.filter(id => id !== 'provenance');
  const appendix = lessonMarkdown(withoutTerm, glossary).split('## Другие термины из текста урока')[1];
  expect(appendix).toContain(`**${glossary.provenance.term}**`);
  expect(appendix).toContain(glossary.provenance.explanation);
});

it('builds the Ask Mentor prompt from the full lesson, marks the selected block and ends with the question', () => {
  saveLearnerData();
  const { lesson, glossary } = store;
  const prompt = askMentorPrompt(lesson, glossary, 'Как проверить сводку агента?', 'cross-check-claims');
  for (const text of [learnerProfile, mentorLearningGoal, ...mentorRules.slice(0, 3), 'Компетенция: Context Engineering', `Тема: ${lesson.title}`, lesson.objective, lessonMarkdown(lesson, glossary, { selectedBlockId: 'cross-check-claims' })]) {
    expect(prompt).toContain(text);
  }
  const marked = prompt.split('**[ВЫБРАННЫЙ БЛОК: начало]**');
  expect(marked).toHaveLength(3); // the note about the marker and the marker in the full lesson
  expect(marked[2]).toMatch(/^\n\n<!-- block: cross-check-claims -->/);
  expect(prompt.trimEnd().endsWith('## Мой вопрос\n\nКак проверить сводку агента?')).toBe(true);
  expect(prompt).not.toMatch(/PRIVATE_/);
  expect(prompt).not.toContain(projectFact);
  const whole = askMentorPrompt(lesson, glossary, 'Вопрос об уроке');
  expect(whole).toContain('Вопрос относится к уроку целиком.');
  expect(whole).not.toContain('ВЫБРАННЫЙ БЛОК');
});

it('prepares an editor request with the agreed principles, all review criteria and no learner data', () => {
  saveLearnerData();
  const { lesson, glossary } = store;
  const prompt = editorRequestPrompt(lesson, glossary, principles);
  for (const text of ['Понятность', 'Логическая последовательность', 'Техническая корректность', 'Когнитивная нагрузка', 'Качество практических заданий', principles.trim(), lessonMarkdown(lesson, glossary)]) {
    expect(prompt).toContain(text);
  }
  expect(prompt).toContain('Ученик не передал вопросов и замечаний.');
  expect(prompt).not.toContain('## Вопросы ученика по ходу урока');
  expect(prompt).not.toMatch(/PRIVATE_/);
  expect(prompt).not.toContain(projectFact);
});

it('adds the learner comment and questions grouped by block in lesson order, with saved mentor answers', () => {
  saveLearnerData();
  const { lesson, glossary } = store;
  const prompt = editorRequestPrompt(lesson, glossary, principles, {
    comment: 'Потерял нить в разборе примера.',
    questions: [
      { blockId: 'cross-check-claims', question: 'Сколько Claims достаточно?', answer: 'Одного-двух, влияющих на решение.', contentRevision: lesson.revision },
      { blockId: 'return-after-break', question: 'Зачем четыре вопроса?', contentRevision: 'brownfield-context-recovery-2' },
      { question: 'Как связаны разделы?', contentRevision: lesson.revision },
    ],
  });
  const questions = prompt.slice(prompt.indexOf('## Вопросы ученика по ходу урока'), prompt.indexOf('## Что сделать'));
  expect(prompt).toContain('## Что не сработало, по словам ученика\n\nПотерял нить в разборе примера.');
  const positions = ['### Урок целиком', 'Как связаны разделы?', '`return-after-break`', 'Зачем четыре вопроса?', '`cross-check-claims`', 'Сколько Claims достаточно?'].map(text => questions.indexOf(text));
  expect(positions.every(index => index >= 0)).toBe(true);
  expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  expect(questions).toContain('<mentor-answer>\n\nОдного-двух, влияющих на решение.\n\n</mentor-answer>');
  expect(questions).toContain('**Ответ наставника не сохранён.**');
  expect(questions).toContain('задан к версии `brownfield-context-recovery-2`');
  for (const text of ['потерял нить, слишком сложно, не соответствует теме, не хватает конкретики', 'То, что сработало, не переписывай.', principles.trim(), lessonMarkdown(lesson, glossary)]) expect(prompt).toContain(text);
  expect(prompt).not.toMatch(/PRIVATE_/);
  expect(prompt).not.toContain(projectFact);
});

it('exports the lesson installed in SQLite, not a changed seed file', () => {
  const installed = store.lesson;
  store.close();
  const seed = JSON.parse(readFileSync(resolve('content/seed/brownfield-context-recovery.json'), 'utf8')) as typeof installed;
  const changedSeed = join(dir, 'changed-seed.json');
  writeFileSync(changedSeed, JSON.stringify({ ...seed, revision: 'seed-only-revision', title: 'Заголовок только в seed' }));
  store = new Store(dir, changedSeed);
  const markdown = lessonMarkdown(store.lesson, store.glossary);
  expect(markdown).toContain(`\`${installed.revision}\``);
  expect(markdown).toContain(`# ${installed.title}`);
  expect(markdown).not.toMatch(/seed-only-revision|Заголовок только в seed/);
});

it('adds remarks grouped by block and the former notes only when the learner includes them', () => {
  saveLearnerData();
  const { lesson, glossary } = store;
  const remarks = [
    { blockId: 'cross-check-claims', text: 'Не хватает примера.', contentRevision: lesson.revision },
    { blockId: 'return-after-break', text: 'Слишком длинный абзац.', contentRevision: 'brownfield-context-recovery-3' },
  ];
  const prompt = editorRequestPrompt(lesson, glossary, principles, { comment: '', questions: [], remarks });
  const section = prompt.slice(prompt.indexOf('## Замечания ученика к блокам'), prompt.indexOf('## Что сделать'));
  const positions = ['`return-after-break`', 'Слишком длинный абзац.', '`cross-check-claims`', 'Не хватает примера.'].map(text => section.indexOf(text));
  expect(positions.every(index => index >= 0)).toBe(true);
  expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  expect(section).toContain('оставлено к версии `brownfield-context-recovery-3`');
  expect(prompt).toContain('По каждому вопросу и замечанию ученика');
  expect(prompt).not.toContain('## Заметки ученика');
  expect(prompt).toContain('Личные ответы на задания, заметки, статусы');
  expect(prompt).not.toMatch(/PRIVATE_/);

  const withNotes = editorRequestPrompt(lesson, glossary, principles, { comment: '', questions: [], notes: 'Раздел → «цитата» → мешает' });
  expect(withNotes).toContain('## Заметки ученика');
  expect(withNotes).toContain('<learner-notes>\n\nРаздел → «цитата» → мешает\n\n</learner-notes>');
  expect(withNotes).toContain('Личные ответы на задания, статусы');
  expect(withNotes).toContain('По каждому вопросу и замечанию ученика');
});

// ENGI-7: assessment is out of the current scope, so the installed lesson and the mentor prompts do not mention it.
it('keeps the assessment caveat out of the lesson text and the mentor prompts', () => {
  const { lesson, glossary } = store;
  const caveat = /уров\S* компетенц|оценк\S* компетенц|Состояние заданий, оценки/i;
  for (const prompt of [askMentorPrompt(lesson, glossary, 'Вопрос об уроке'), askMentorPrompt(lesson, glossary, 'Вопрос', 'mastery-criteria'), editorRequestPrompt(lesson, glossary, '')]) {
    expect(prompt).not.toMatch(caveat);
  }
  const { prompt, context } = store.mentor.previewExport({ question: 'Что дальше?', answerKeys: [], includeProject: false });
  expect(prompt).not.toMatch(caveat);
  expect(context.unknowns).toContain('Время на эту сессию неизвестно. Приложение не проверяло внешний репозиторий.');
  expect(mentorRules.at(-1)).toBe('Доступны запись обратной связи и рекомендация. Состояние заданий, проект и содержание урока меняет пользователь.');
});
