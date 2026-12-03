import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Download } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import type { MentorContext, MentorResponse } from '../../src/shared/mentor';

const screenshots = 'docs/history/s02/screenshots';
const download = async (item: Download) => readFile((await item.path())!, 'utf8');

function response(context: MentorContext): MentorResponse {
  const task = context.currentLesson.targets.find(target => target.type === 'exercise');
  if (!task) throw new Error('The export fixture needs an exercise target');
  return {
    schemaVersion: 'mentor-response/1', responseId: randomUUID(), requestId: context.requestId, instanceEpoch: context.instanceEpoch,
    baseRevision: context.baseRevision, reply: 'Отдельно назови **утверждение** и его источник.',
    evidenceRefs: [], findings: [{ text: 'У задания есть проверяемый результат.', basisRefs: [task.ref] }],
    unknowns: ['Текущая сводка ещё не проверена.'], rationale: 'Начни с одного проверяемого утверждения.',
    operations: [{ type: 'feedback.add', opId: 'fixture-feedback', scope: task.ref, markdown: 'Проверь, откуда взялось утверждение.', rationale: 'Так видно основание вывода.', evidenceRefs: [] }],
    nextAction: { kind: 'continue_task', targetRef: task.ref, objective: 'Понять, откуда взялось утверждение', reason: 'Сначала нужна сводка, которую можно проверить', expectedResult: 'Одно утверждение с указанным источником' },
  };
}

test('asks at a block, copies a prompt, safely stores optional Markdown and restores focus', async ({ context, page, lab }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(`${lab.url}/#/lesson/knowledge-and-interview`);
  const block = page.locator('#block-interview-answer');
  const learnerAnswer = block.locator('textarea');
  await learnerAnswer.fill('Личный черновик. Остаётся в уроке.');
  const trigger = block.getByRole('button', { name: /Спросить об этом блоке/ });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Спросить наставника' });
  const question = dialog.getByLabel('Учебный вопрос');
  await expect(question).toBeFocused();
  await question.fill('Как объяснить на интервью, почему сводку агента нужно проверять?');
  await dialog.getByRole('button', { name: 'Подготовить промпт' }).click();
  const prompt = dialog.getByRole('textbox', { name: 'Готовый промпт' });
  await expect(prompt).toHaveValue(/interview-answer/);
  expect(await prompt.inputValue()).not.toContain('Личный черновик');
  expect(await prompt.inputValue()).not.toContain('mentor-response/1');
  await dialog.getByRole('button', { name: 'Копировать промпт' }).click();
  await expect(dialog.getByText('Промпт скопирован.')).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(await prompt.inputValue());
  await page.screenshot({ path: `${screenshots}/ask-mentor-desktop.png` });
  await dialog.getByText('Сохранить ответ из чата').click();
  await dialog.getByLabel('Ответ наставника').fill('Отдельно назови **свой вывод**.\n\n[опасная ссылка](javascript:alert%281%29)\n\n<img src="x" onerror="alert(1)">\n\n![обычная картинка](https://external.invalid/pixel.png)');
  await dialog.getByRole('button', { name: 'Сохранить ответ', exact: true }).click();
  await expect(dialog.getByText('Ответ сохранён локально в истории.')).toBeVisible();
  await dialog.getByText('История обратной связи').click();
  await dialog.getByText(/Ответ на вопрос ·/).click();
  await expect(dialog.locator('strong', { hasText: 'свой вывод' })).toBeVisible();
  await expect(dialog.getByText('опасная ссылка')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'опасная ссылка' })).toHaveCount(0);
  await expect(dialog.locator('img')).toHaveCount(0);
  expect((await new AxeBuilder({ page }).include('.mentor-dialog').analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(learnerAnswer).toHaveValue('Личный черновик. Остаётся в уроке.');
  await page.reload();
  await expect(learnerAnswer).toHaveValue('Личный черновик. Остаётся в уроке.');
  await trigger.click();
  await dialog.getByText('История обратной связи').click();
  await expect(dialog.getByText(/Ответ на вопрос ·/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Спросить наставника', exact: true }).click();
  await dialog.getByLabel('Учебный вопрос').fill('Как подойти к задаче восстановления контекста?');
  await dialog.getByRole('button', { name: 'Подготовить промпт' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Готовый промпт' })).toHaveValue(/sectionSummaries/);
});

test('exports filtered context in every format, previews and applies a response, and follows the recommendation after restart', async ({ page, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  await page.locator('#interview-answer').fill('Мой сохранённый ответ. Приватный фрагмент.');
  await page.locator('#interview-answer').blur();
  const trigger = page.getByRole('button', { name: 'Синхронизация обучения', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Синхронизация обучения' });
  await dialog.getByLabel('Цель синхронизации').fill('Помоги выбрать небольшое действие после изучения урока.');
  await dialog.getByText('Личные данные').click();
  const answer = dialog.getByRole('checkbox', { name: 'Подготовка к собеседованию' });
  await answer.check();
  await dialog.getByRole('checkbox', { name: 'Сводка проекта' }).check();
  await dialog.getByRole('button', { name: 'Просмотреть контекст' }).click();
  await expect(dialog.getByText(/личных записей 1.*сводка проекта включена/)).toBeVisible();
  await answer.uncheck();
  await dialog.getByRole('checkbox', { name: 'Сводка проекта' }).uncheck();
  await dialog.getByText('Личные данные').click();
  await dialog.getByRole('button', { name: 'Просмотреть контекст' }).click();
  await expect(dialog.getByText(/личных записей 0.*сводка проекта исключена/)).toBeVisible();
  await page.screenshot({ path: `${screenshots}/sync-context-desktop.png` });
  // Force the clipboard fallback without relying on browser permission defaults.
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('Clipboard unavailable')); });
  await dialog.getByRole('button', { name: 'Копировать пакет' }).click();
  const fallback = dialog.getByRole('textbox', { name: 'Готовый пакет' });
  await expect(fallback).toBeFocused();
  expect(await fallback.evaluate(element => (element as HTMLTextAreaElement).selectionEnd)).toBe((await fallback.inputValue()).length);
  const getFile = async (label: string) => {
    const [item] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: label, exact: true }).click()]);
    return { name: item.suggestedFilename(), text: await download(item) };
  };
  const json = await getFile('Скачать JSON контекста');
  const prompt = await getFile('Скачать промпт');
  const schema = await getFile('Скачать схему ответа');
  expect([json.name, prompt.name, schema.name]).toEqual(['context.json', 'mentor-prompt.md', 'response.schema.json']);
  expect(prompt.text).toContain(json.text);
  expect(prompt.text).toContain(schema.text);
  expect(prompt.text).toBe(await fallback.inputValue());
  for (const data of [json.text, prompt.text]) expect(data).not.toMatch(/Приватный фрагмент|value:interview-answer:|HetmanInvest/);
  const exported = JSON.parse(json.text) as MentorContext;
  const fixture = response(exported);
  await dialog.getByLabel('Ответ в JSON').fill('{');
  await dialog.getByRole('button', { name: 'Проверить ответ' }).click();
  await expect(dialog.getByRole('alert')).toContainText('один JSON-объект');
  await dialog.getByText('Промпт для исправления ответа').click();
  expect(await dialog.getByRole('textbox', { name: 'Промпт для исправления' }).inputValue()).toContain(schema.text);
  await dialog.locator('input[type=file]').setInputFiles({ name: 'reply.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)) });
  await expect(dialog.getByLabel('Ответ в JSON')).toHaveValue(JSON.stringify(fixture));
  await dialog.getByRole('button', { name: 'Проверить ответ' }).click();
  await expect(dialog.getByRole('heading', { name: 'Что сохранится' })).toBeVisible();
  await expect(dialog.getByText('Одно утверждение с указанным источником', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Применить предложения' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${screenshots}/sync-review-desktop.png` });
  await dialog.getByRole('button', { name: 'Применить предложения' }).click();
  await expect(dialog.getByRole('heading', { name: 'Ответ применён', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Проверить ответ' }).click();
  await expect(dialog.getByRole('heading', { name: 'Этот ответ уже применён' })).toBeVisible();
  await dialog.getByText('История обратной связи').click();
  await expect(dialog.getByText(/Ответ из синхронизации ·/)).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Закрыть окно наставника' }).click();
  await page.getByRole('link', { name: 'Сегодня' }).click();
  await expect(page.getByText('Совет наставника')).toBeVisible();
  await expect(page.getByText(/Одно утверждение с указанным источником/)).toBeVisible();
  await page.screenshot({ path: `${screenshots}/today-recommendation-desktop.png` });
  await lab.restart();
  await page.reload();
  await expect(page.getByText('Совет наставника')).toBeVisible();
  await page.getByRole('button', { name: 'Перейти к действию' }).click();
  const target = exported.currentLesson.targets.find(item => item.ref === fixture.nextAction?.targetRef)!;
  await expect(page.locator(`#block-${target.blockId}`)).toBeFocused();
  await expect(page.locator(`select[id="${target.blockId}"]`)).toHaveValue('in_progress');
  await expect(page.locator('#interview-answer')).toHaveValue('Мой сохранённый ответ. Приватный фрагмент.');
});

test('rejects stale responses after a learner save and shows the option to preserve only text on a dark mobile screen', async ({ page, lab }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${lab.url}/#/lesson`);
  const trigger = page.getByRole('button', { name: 'Синхронизация обучения', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Синхронизация обучения' });
  await trigger.click();
  await dialog.getByRole('button', { name: 'Просмотреть контекст' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Скачать JSON контекста' }).click()]);
  const fixture = response(JSON.parse(await download(file)) as MentorContext);
  await dialog.getByRole('button', { name: 'Закрыть окно наставника' }).click();
  await page.locator('#interview-answer').fill('Уточнил собственное рассуждение после экспорта.');
  await page.locator('#interview-answer').blur();
  await trigger.click();
  await dialog.getByLabel('Ответ в JSON').fill(JSON.stringify(fixture));
  await dialog.getByRole('button', { name: 'Проверить ответ' }).click();
  await expect(dialog.getByRole('heading', { name: 'Учебный контекст устарел' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Применить предложения' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Сохранить только текст ответа' }).scrollIntoViewIfNeeded();
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: `${screenshots}/sync-stale-mobile-dark.png` });
  await dialog.getByRole('button', { name: 'Сохранить только текст ответа' }).click();
  await expect(dialog.getByRole('status')).toContainText('Текст сохранён в истории');
  await dialog.getByRole('button', { name: 'Закрыть окно наставника' }).click();
  await page.goto(lab.url);
  await expect(page.getByText('Совет наставника')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Получить сводку Multica' })).toBeVisible();
});
