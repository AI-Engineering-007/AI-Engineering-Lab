import { test, expect } from './fixtures';
import AxeBuilder from '@axe-core/playwright';

test('Today prioritizes goal and action before the compact project disclosure on desktop and mobile', async ({ page, lab }) => {
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 }); await page.goto(lab.url);
    await expect(page.getByRole('heading', { name: 'Сегодня', exact: true })).toBeVisible();
    await expect(page.getByText('Компетенция', { exact: true })).toBeVisible();
    await expect(page.getByText('Тема текущего урока')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Context Engineering', exact: true })).toBeVisible();
    const goal = page.locator('.today-objective'); const action = page.locator('.next-step'); const project = page.locator('.project-context');
    expect(await project.getAttribute('open')).toBeNull();
    expect((await action.boundingBox())!.y).toBeLessThan((await project.boundingBox())!.y);
    expect((await goal.boundingBox())!.y).toBeLessThan((await action.boundingBox())!.y);
    await expect(action.getByRole('heading', { name: 'Получи сводку Multica' })).toBeInViewport();
    await expect(page.getByText('Кабинет инвестора работает по сообщению пользователя.', { exact: true })).not.toBeVisible();
    await project.locator('summary').click();
    await expect(project.getByText('Кабинет инвестора работает по сообщению пользователя.', { exact: true })).toBeVisible();
    await project.locator('summary').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test('inline glossary supports hover, moving into the definition, click, keyboard and safe placement', async ({ page, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  const term = page.locator('#mental-model').getByRole('button', { name: 'claims', exact: true }).first();
  await term.hover();
  const popup = page.getByRole('dialog', { name: 'Claims', exact: true });
  await expect(popup).toBeVisible();
  await popup.hover(); await expect(popup).toBeVisible();
  await page.locator('.lesson-header h1').hover(); await expect(popup).not.toBeVisible();
  await term.click(); await expect(popup).toBeVisible();
  await expect(popup.getByText('We verified the highest-risk claims before resuming implementation.')).toBeVisible();
  await popup.getByRole('button', { name: 'Закрыть определение' }).click();
  await expect(popup).not.toBeVisible(); await expect(term).toBeFocused();
  await page.keyboard.press('Enter'); await expect(popup).toBeVisible();
  await page.keyboard.press('Escape'); await expect(popup).not.toBeVisible(); await expect(term).toBeFocused();
  await page.keyboard.press('Space'); await expect(popup).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 800 });
  await term.scrollIntoViewIfNeeded(); await term.click();
  const box = (await popup.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(800);
  await page.screenshot({ path: 'docs/history/s01/screenshots/s01-glossary-mobile.png' });
});

test('touch tap opens and closes a definition with acronym expansion', async ({ browser, lab }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(lab.url);
  await page.getByRole('button', { name: 'Открыть урок', exact: true }).tap();
  await page.getByLabel('Раздел урока').selectOption('engineering-example');
  const csv = page.locator('#engineering-example').getByRole('button', { name: 'CSV', exact: true }).first();
  await csv.tap();
  const popup = page.getByRole('dialog', { name: 'CSV', exact: true });
  await expect(popup).toBeVisible(); await expect(popup.getByText('Comma-Separated Values', { exact: true })).toBeVisible();
  await popup.getByRole('button', { name: 'Закрыть определение' }).tap(); await expect(popup).not.toBeVisible();
  await context.close();
});

test('recovery steps render as an ordered list; callouts and glossary retain contrast in both themes', async ({ page, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  const steps = page.locator('#block-recovery-procedure ol');
  await expect(steps.locator(':scope > li')).toHaveCount(6);
  await expect(steps.locator(':scope > li').first()).toContainText('Назови решение.');
  await expect(page.getByRole('note', { name: 'Критерии освоения урока' })).toBeVisible();
  const term = page.locator('#mental-model').getByRole('button', { name: 'claims', exact: true }).first();
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Включить тёмную тему' }).click();
    await term.click();
    await expect(page.getByRole('dialog', { name: 'Claims', exact: true })).toBeVisible();
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(audit.violations).toEqual([]);
    if (theme === 'dark') await page.screenshot({ path: 'docs/history/s01/screenshots/s01-lesson-glossary-dark.png' });
    await page.keyboard.press('Escape');
  }
});

test.describe('existing installation', () => {
  test.use({ labSeed: 'legacy' });
  test('shows the revised lesson and retains prior answers, notes and revision links', async ({ page, request, lab }) => {
    const state = await (await request.get(`${lab.url}/api/bootstrap`)).json();
    expect(state.lesson.revision).toBe('brownfield-context-recovery-5');
    expect(state.values['interview-answer'].contentRevision).toBe('brownfield-context-recovery-1');
    expect(state.position).toEqual({ sectionId: 'mental-model', ratio: .2 });
    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.getByLabel('Мой ответ для интервью', { exact: true })).toHaveValue('Fixture answer saved before refinement');
    // The notes section is gone from the lesson; its saved text stays and opens in the editor feedback dialog.
    expect(state.values['lesson-notes'].value).toBe('Fixture note saved before refinement');
    await expect(page.locator('#lesson-notes')).toHaveCount(0);
    await page.getByRole('button', { name: 'Отзыв о уроке для редактора' }).click();
    const dialog = page.getByRole('dialog', { name: 'Отзыв о уроке для редактора' });
    await dialog.getByRole('heading', { name: 'Прежние личные заметки' }).click();
    await expect(dialog.getByText('Fixture note saved before refinement')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#block-recovery-procedure ol > li')).toHaveCount(6);
  });
});
