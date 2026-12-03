import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';

const screenshots = 'docs/history/s02/screenshots';
const clipboard = (page: import('@playwright/test').Page) => page.evaluate(() => navigator.clipboard.readText()).then(text => text.replaceAll('\r\n', '\n'));

test.describe('history saved before questions were stored', () => {
  test.use({ labSeed: 'question-less-feedback' });
  test('shows an unknown question instead of inventing one, on a dark mobile screen', async ({ page, lab }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`${lab.url}/#/lesson/knowledge-and-interview`);
    const trigger = page.locator('#block-interview-answer').getByRole('button', { name: /Спросить об этом блоке/ });
    const box = await trigger.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Спросить наставника' });
    const item = dialog.locator('.mentor-history-item');
    await expect(item).toHaveCount(1);
    await expect(item.locator('.mentor-question')).toHaveText('Вопрос неизвестен');
    await expect(item).toContainText('Синхронизация обучения · Подготовка к собеседованию · версия контента brownfield-context-recovery-3');
    await item.getByText('Ответ наставника').click();
    await expect(item.locator('strong', { hasText: 'ответ' })).toBeVisible();
    const answer = item.locator('.mentor-answer');
    expect(await answer.evaluate(element => element.getBoundingClientRect().left - element.parentElement!.getBoundingClientRect().left)).toBeGreaterThanOrEqual(16);
    expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await item.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${screenshots}/refinement-history-unknown-mobile-dark.png` });
    expect((await new AxeBuilder({ page }).include('.mentor-dialog').analyze()).violations).toEqual([]);
  });
});

test.describe('lesson export after an earlier installation', () => {
  test.use({ labSeed: 'legacy' });
  test('copies the installed lesson and an editor request without learner data, with a manual fallback', async ({ context, page, lab }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.locator('#interview-answer')).toHaveValue('Fixture answer saved before refinement');
    await expect(page.locator('#lesson-notes')).toHaveValue('Fixture note saved before refinement');
    await page.getByRole('button', { name: 'Копировать урок' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Урок скопирован в Markdown' })).toContainText('символов. Личные ответы и заметки не включены.');
    const lesson = await clipboard(page);
    const { revision } = await (await page.request.get(`${lab.url}/api/bootstrap`)).json().then((data: { lesson: { revision: string } }) => data.lesson);
    expect(lesson).toContain(`Версия контента: \`${revision}\``);
    for (const part of ['# Brownfield Context Recovery', 'Идентификатор урока: `brownfield-context-recovery`', '## Образовательная цель', '## Практика', '**Критерии выполнения:**', '### Термины урока', '### Вопрос: Подготовка к собеседованию', '### Рефлексия:']) expect(lesson).toContain(part);
    for (const part of ['Fixture answer saved before refinement', 'Fixture note saved before refinement', 'Кабинет инвестора работает по сообщению пользователя']) expect(lesson).not.toContain(part);
    await page.screenshot({ path: `${screenshots}/refinement-lesson-export-desktop.png` });
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать .md' }).click()]);
    expect(file.suggestedFilename()).toBe('brownfield-context-recovery.md');
    expect((await readFile((await file.path())!, 'utf8')).replaceAll('\r\n', '\n')).toBe(lesson);

    await page.getByRole('button', { name: 'Подготовить запрос на редактуру' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Запрос на редактуру скопирован' })).toBeVisible();
    const editor = await clipboard(page);
    for (const part of ['Educational Editor', 'Понятность', 'Логическая последовательность', 'Техническая корректность', 'Когнитивная нагрузка', 'Качество практических заданий', '# Content Design Guidelines', lesson]) expect(editor).toContain(part);
    expect(editor).not.toContain('Fixture answer saved before refinement');

    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('Clipboard unavailable')); });
    await page.getByRole('button', { name: 'Копировать урок' }).click();
    const fallback = page.getByRole('textbox', { name: 'Урок в Markdown' });
    await expect(fallback).toBeFocused();
    expect(await fallback.evaluate(element => (element as HTMLTextAreaElement).selectionEnd)).toBe((await fallback.inputValue()).length);
    expect((await fallback.inputValue()).replaceAll('\r\n', '\n')).toBe(lesson);
    expect((await new AxeBuilder({ page }).include('.lesson-header').include('.lesson-export').analyze()).violations).toEqual([]);
  });

  test('keeps the lesson header and block actions usable on a narrow screen', async ({ page, lab }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.getByRole('button', { name: 'Подготовить запрос на редактуру' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator('#block-orientation-theory').getByRole('button', { name: /Спросить об этом блоке/ }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${screenshots}/refinement-lesson-mobile.png` });
  });
});
