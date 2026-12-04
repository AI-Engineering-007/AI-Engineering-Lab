import { test, expect } from './fixtures';
import type { APIRequestContext } from '@playwright/test';

type State = { lesson: { revision: string }; values: Record<string, { value: string; contentRevision?: string }>; position: unknown };
const state = async (request: APIRequestContext, url: string) => (await (await request.get(`${url}/api/bootstrap`)).json()) as State;

test('remarks for the editor are left at a block, survive reload and go into the editor request', async ({ page, request, lab, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: lab.url });
  await page.goto(`${lab.url}/#/lesson`);
  await expect(page.locator('.lesson-header')).toContainText('Версия контента: brownfield-context-recovery-5');
  await expect(page.getByRole('heading', { name: 'Личные заметки' })).toHaveCount(0);
  const first = 'fixture: непонятно, к чему пример с журналом';
  const second = 'fixture: мешает порядок абзацев, идея: поменять местами';
  const leave = async (blockId: string, text: string) => {
    await page.locator(`#block-${blockId}`).getByRole('button', { name: /Вопрос или замечание к блоку/ }).click();
    await page.getByRole('button', { name: 'Замечание для редактора', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Замечание для редактора' });
    await dialog.getByLabel('Замечание', { exact: true }).fill(text);
    await dialog.getByRole('button', { name: 'Сохранить замечание' }).click();
    await expect(dialog.getByText('Замечание сохранено.', { exact: false })).toBeVisible();
    await expect(dialog.getByLabel('Замечание', { exact: true })).toHaveValue('');
    await expect(dialog.getByRole('heading', { name: 'Замечания к этому блоку (1)' })).toBeVisible();
    await page.keyboard.press('Escape');
  };
  await leave('csv-report-claims', first);
  // The dialog remembers the remark mode for the next block in this session.
  await page.locator('#block-practice-scope').getByRole('button', { name: /Вопрос или замечание к блоку/ }).click();
  await expect(page.getByRole('dialog', { name: 'Замечание для редактора' })).toBeVisible();
  await page.keyboard.press('Escape');
  await leave('practice-scope', second);
  const history = await (await request.get(`${lab.url}/api/mentor/history`)).json() as { feedback: { source: string; remark?: string }[] };
  expect(history.feedback.map(record => [record.source, record.remark])).toEqual([['remark', second], ['remark', first]]);

  await page.reload();
  await page.getByRole('button', { name: 'Отзыв о уроке для редактора' }).click();
  const editor = page.getByRole('dialog', { name: 'Отзыв о уроке для редактора' });
  await expect(editor.getByRole('heading', { name: 'Замечания к блокам (2)' })).toBeVisible();
  await expect(editor.getByRole('heading', { name: 'Прежние личные заметки' })).toHaveCount(0);
  await editor.getByRole('button', { name: 'Копировать промпт' }).click();
  await expect(editor.getByText('Промпт скопирован.')).toBeVisible();
  const prompt = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
  const remarks = prompt.slice(prompt.indexOf('## Замечания ученика к блокам'), prompt.indexOf('## Что сделать'));
  expect(remarks.indexOf(`**Замечание.** ${first}`)).toBeGreaterThan(remarks.indexOf('`csv-report-claims`'));
  expect(remarks.indexOf(`**Замечание.** ${second}`)).toBeGreaterThan(remarks.indexOf('`practice-scope`'));
  // Remarks are not mixed into the Ask Mentor history of a block.
  await page.keyboard.press('Escape');
  await page.locator('#block-csv-report-claims').getByRole('button', { name: /Вопрос или замечание к блоку/ }).click();
  await page.getByRole('button', { name: 'Вопрос наставнику', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Спросить наставника' }).getByRole('heading', { name: 'Вопросы и ответы (0)' })).toBeVisible();
});

test('the block action adds no line of its own and stays beside the block on every width', async ({ page, lab }) => {
  for (const width of [1280, 900, 390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${lab.url}/#/lesson`);
    const block = page.locator('#block-return-after-break');
    const [blockBox, contentBox, buttonBox] = await Promise.all([block.boundingBox(), block.locator('.prose').boundingBox(), block.getByRole('button', { name: /Вопрос или замечание к блоку/ }).boundingBox()]);
    expect(Math.abs(blockBox!.height - contentBox!.height)).toBeLessThan(1);
    expect(buttonBox!.width).toBeGreaterThanOrEqual(44);
    expect(buttonBox!.height).toBeGreaterThanOrEqual(44);
    // The icon sits in the gutter right of the text; at most the edge of its 44px target reaches into it.
    expect(buttonBox!.x).toBeGreaterThan(contentBox!.x + contentBox!.width - 8);
    expect(Math.abs(buttonBox!.y - contentBox!.y)).toBeLessThan(12);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('the new transfer question saves its own answer', async ({ page, request, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  const question = page.locator('#block-transfer-retry-answer');
  await expect(question.getByRole('heading', { name: 'Перенос в другую задачу' })).toBeVisible();
  await question.getByLabel('Мой ответ', { exact: true }).fill('Fixture transfer answer');
  await expect.poll(async () => (await state(request, lab.url)).values['transfer-retry-answer']).toMatchObject({ value: 'Fixture transfer answer', contentRevision: 'brownfield-context-recovery-5' });
});

test.describe('installed revision 3', () => {
  test.use({ labSeed: 'revision-3' });
  test('opens the current revision and keeps earlier answers, task state, position and mentor history', async ({ page, request, lab }) => {
    const current = await state(request, lab.url);
    expect(current.lesson.revision).toBe('brownfield-context-recovery-5');
    expect(current.values['knowledge-answer']).toMatchObject({ value: 'Fixture answer about Evidence saved on revision 3', contentRevision: 'brownfield-context-recovery-3' });
    expect(current.values['transfer-retry-answer']).toMatchObject({ value: '', contentRevision: 'brownfield-context-recovery-5' });
    expect(current.values['obtain-summary'].value).toBe('not_started');
    expect(current.position).toEqual({ sectionId: 'orientation', ratio: .6 });
    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.locator('#block-knowledge-answer').getByLabel('Мой ответ', { exact: true })).toHaveValue('Fixture answer about Evidence saved on revision 3');
    await expect(page.locator('#block-transfer-retry-answer').getByLabel('Мой ответ', { exact: true })).toHaveValue('');
    // The removed block's question stays in the full sync history, which is collapsed by default.
    await page.getByRole('button', { name: 'Синхронизация обучения' }).click();
    const dialog = page.getByRole('dialog', { name: 'Синхронизация обучения' });
    await dialog.locator('details.mentor-history > summary').first().click();
    await expect(dialog.getByText('Fixture question about the boundary callout')).toBeVisible();
  });
});

// ENGI-7: revision 5 drops the assessment caveat; the interface does not add its own.
const assessmentCaveat = /уров\S* компетенц|оценк\S* компетенц|не присваива/i;
test.describe('installed revision 4', () => {
  test.use({ labSeed: 'revision-4' });
  test('opens revision 5 without assessment caveats and keeps answers, task states, position and mentor history after restart', async ({ page, request, lab }) => {
    const check = async () => {
      const current = await state(request, lab.url);
      expect(current.lesson.revision).toBe('brownfield-context-recovery-5');
      expect(current.values['knowledge-answer']).toMatchObject({ value: 'Fixture answer saved on revision 4', contentRevision: 'brownfield-context-recovery-4' });
      expect(current.values['transfer-retry-answer']).toMatchObject({ value: 'Fixture transfer answer saved on revision 4', contentRevision: 'brownfield-context-recovery-4' });
      for (const key of ['obtain-summary', 'cross-check-claims', 'write-handoff']) expect(current.values[key].value).toBe('completed');
      expect(current.position).toEqual({ sectionId: 'assessment', ratio: .3 });
      const history = await (await request.get(`${lab.url}/api/mentor/history`)).json() as { feedback: { question?: string }[] };
      expect(history.feedback.map(item => item.question)).toEqual(['Fixture question about the mastery criteria']);
    };
    await check();
    await lab.restart();
    await check();

    // Every task is marked, so Today shows the closing step without a remark about assessment.
    await page.goto(`${lab.url}/#/today`);
    const step = page.locator('.next-step');
    await expect(step).toContainText('Вернись к ответам, рефлексии и материалам проверки.');
    await expect(step).not.toContainText(assessmentCaveat);

    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.locator('.lesson-header')).toContainText('Версия контента: brownfield-context-recovery-5');
    await expect(page.locator('#block-mastery-criteria')).toContainText('Для результата Context Recovery на реальном проекте нужны основания из этого проекта.');
    await expect(page.locator('.lesson-outline')).not.toContainText(assessmentCaveat);
    await expect(page.locator('#main-content')).not.toContainText(assessmentCaveat);
    await expect(page.locator('#block-transfer-retry-answer').getByLabel('Мой ответ', { exact: true })).toHaveValue('Fixture transfer answer saved on revision 4');
  });
});
