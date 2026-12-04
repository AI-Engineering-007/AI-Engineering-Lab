import { randomUUID } from 'node:crypto';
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
    await expect(dialog.getByRole('heading', { name: 'Вопросы и ответы (1)' })).toBeVisible();
    await dialog.locator('details.mentor-history > summary').click();
    const item = dialog.locator('.mentor-history-item');
    await expect(item).toHaveCount(1);
    await expect(item.locator('.mentor-question')).toHaveText('Вопрос неизвестен');
    await expect(item).toContainText('Синхронизация обучения · Вопрос для собеседования · версия контента brownfield-context-recovery-3');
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

test.describe('lesson feedback for the editor after an earlier installation', () => {
  test.use({ labSeed: 'legacy' });
  test('sends selected questions with mentor answers and a comment, never learner answers, with a manual fallback', async ({ context, page, lab }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.locator('#interview-answer')).toHaveValue('Fixture answer saved before refinement');
    await expect(page.locator('#lesson-notes')).toHaveValue('Fixture note saved before refinement');
    const { csrfToken, lesson } = await (await page.request.get(`${lab.url}/api/bootstrap`)).json() as { csrfToken: string; lesson: { revision: string } };
    const save = (body: object) => page.request.put(`${lab.url}/api/mentor/feedback`, { headers: { origin: lab.url, 'x-csrf-token': csrfToken }, data: body });
    expect((await save({ id: randomUUID(), blockId: 'cross-check-claims', question: 'Сколько Claims достаточно для решения?', markdown: 'Одного-двух, которые влияют на ближайший шаг.' })).ok()).toBe(true);
    expect((await save({ id: randomUUID(), blockId: 'return-after-break', question: 'Приватный вопрос, который я не передаю' })).ok()).toBe(true);
    await expect(page.getByRole('button', { name: 'Копировать урок' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Отзыв о уроке для редактора' }).click();
    const dialog = page.getByRole('dialog', { name: 'Отзыв о уроке для редактора' });
    const comment = dialog.getByLabel(/Что не сработало в уроке/);
    await expect(comment).toBeFocused();
    await expect(dialog.getByRole('heading', { name: 'Вопросы по ходу урока (2)' })).toBeVisible();
    await expect(dialog.getByText('Выбрано 2 из 2.', { exact: false })).toBeHidden();
    await dialog.locator('details.mentor-history > summary').click();
    await expect(dialog.getByText('Выбрано 2 из 2.', { exact: false })).toBeVisible();
    const boxes = dialog.getByRole('checkbox');
    await expect(boxes).toHaveCount(2);
    // Lesson order: «Зачем восстанавливать контекст» comes before «Практика на HetmanInvest».
    await expect(boxes.nth(0)).toHaveAccessibleName(/Приватный вопрос/);
    await boxes.nth(0).uncheck();
    await expect(dialog.getByText('Выбрано 1 из 2.', { exact: false })).toBeVisible();
    await comment.fill('Потерял нить в разборе примера.');
    await dialog.getByRole('button', { name: 'Копировать промпт' }).click();
    await expect(dialog.getByText('Промпт скопирован.')).toBeVisible();
    const request = await clipboard(page);
    for (const part of ['Educational Editor', '## Что не сработало, по словам ученика\n\nПотерял нить в разборе примера.', '«Сверь одно или два важных утверждения»', 'Сколько Claims достаточно для решения?', 'Одного-двух, которые влияют на ближайший шаг.', 'не хватает конкретики', '# Content Design Guidelines', `Версия контента: \`${lesson.revision}\``, '## Практика', '**Критерии выполнения:**', '### Термины урока']) expect(request).toContain(part);
    for (const part of ['Приватный вопрос', 'Fixture answer saved before refinement', 'Fixture note saved before refinement', 'Кабинет инвестора работает по сообщению пользователя']) expect(request).not.toContain(part);
    await page.screenshot({ path: `${screenshots}/refinement-editor-feedback-desktop.png` });
    expect((await new AxeBuilder({ page }).include('.mentor-dialog').analyze()).violations).toEqual([]);

    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Отзыв о уроке для редактора' }).click();
    await expect(comment).toHaveValue('Потерял нить в разборе примера.');
    await dialog.locator('details.mentor-history > summary').click();
    await expect(boxes.nth(0)).not.toBeChecked();
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('Clipboard unavailable')); });
    await dialog.getByRole('button', { name: 'Копировать промпт' }).click();
    const fallback = dialog.getByRole('textbox', { name: 'Полный запрос' });
    await expect(fallback).toBeFocused();
    expect(await fallback.evaluate(element => (element as HTMLTextAreaElement).selectionEnd)).toBe((await fallback.inputValue()).length);
    expect((await fallback.inputValue()).replaceAll('\r\n', '\n')).toBe(request);
  });

  test('keeps the lesson header and block actions usable on a narrow screen', async ({ page, lab }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${lab.url}/#/lesson`);
    await expect(page.getByRole('button', { name: 'Отзыв о уроке для редактора' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // The mobile menu closes on a press outside it, like the dialogs.
    await page.getByRole('button', { name: 'Открыть меню' }).click();
    await expect(page.locator('#global-sidebar')).toBeVisible();
    await page.mouse.click(350, 700);
    await expect(page.locator('#global-sidebar')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Открыть меню' })).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#block-return-after-break').getByRole('button', { name: /Спросить об этом блоке/ }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${screenshots}/refinement-lesson-mobile.png` });
  });
});
