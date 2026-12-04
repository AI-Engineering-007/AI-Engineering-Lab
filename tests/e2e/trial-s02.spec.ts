import { test, expect } from './fixtures';
import type { APIRequestContext } from '@playwright/test';

type State = { lesson: { revision: string }; values: Record<string, { value: string; contentRevision?: string }>; position: unknown };
const state = async (request: APIRequestContext, url: string) => (await (await request.get(`${url}/api/bootstrap`)).json()) as State;

test('the trial revision is identified and lesson feedback survives reload and copies as one batch', async ({ page, request, lab, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: lab.url });
  await page.goto(`${lab.url}/#/lesson`);
  await expect(page.locator('.lesson-header')).toContainText('Версия контента: brownfield-context-recovery-4');
  const notes = page.getByLabel('Наблюдения, вопросы и ссылки', { exact: true });
  const first = 'Как читать отчёт, спецификацию и тест → «Если два человека ссылаются на один журнал» → fixture: непонятно, к чему пример';
  const second = 'Практика на HetmanInvest → «Сессия заканчивается записью о проверке» → fixture: мешает порядок абзацев → идея: поменять местами';
  await notes.fill(first);
  await expect.poll(async () => (await state(request, lab.url)).values['lesson-notes'].value).toBe(first);
  await notes.fill(`${first}\n${second}`);
  await expect.poll(async () => (await state(request, lab.url)).values['lesson-notes'].value).toBe(`${first}\n${second}`);
  await page.reload();
  await expect(notes).toHaveValue(`${first}\n${second}`);
  await page.getByRole('button', { name: 'Копировать заметки' }).click();
  await expect(page.getByText('Скопировано', { exact: true })).toBeVisible();
  // Windows clipboard may return CRLF line endings.
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(`${first}\n${second}`);
  // The note stays a personal record: it is not turned into mentor history.
  const history = await (await request.get(`${lab.url}/api/mentor/history`)).json() as { feedback: unknown[] };
  expect(history.feedback).toEqual([]);
});

test('the new transfer question saves its own answer', async ({ page, request, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  const question = page.locator('#block-transfer-retry-answer');
  await expect(question.getByRole('heading', { name: 'Перенос в другую задачу' })).toBeVisible();
  await question.getByLabel('Мой ответ', { exact: true }).fill('Fixture transfer answer');
  await expect.poll(async () => (await state(request, lab.url)).values['transfer-retry-answer']).toMatchObject({ value: 'Fixture transfer answer', contentRevision: 'brownfield-context-recovery-4' });
});

test.describe('installed revision 3', () => {
  test.use({ labSeed: 'revision-3' });
  test('opens revision 4 and keeps earlier answers, task state, position and mentor history', async ({ page, request, lab }) => {
    const current = await state(request, lab.url);
    expect(current.lesson.revision).toBe('brownfield-context-recovery-4');
    expect(current.values['knowledge-answer']).toMatchObject({ value: 'Fixture answer about Evidence saved on revision 3', contentRevision: 'brownfield-context-recovery-3' });
    expect(current.values['transfer-retry-answer']).toMatchObject({ value: '', contentRevision: 'brownfield-context-recovery-4' });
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
