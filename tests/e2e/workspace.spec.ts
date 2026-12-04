import { test, expect } from './fixtures';
import AxeBuilder from '@axe-core/playwright';
import type { APIRequestContext } from '@playwright/test';

async function saved(request: APIRequestContext, url: string, key: string, value: string) {
  await expect.poll(async () => ((await (await request.get(`${url}/api/bootstrap`)).json()) as { values: Record<string, { value: string }> }).values[key].value).toBe(value);
}

test('fresh Today, self-contained lesson, glossary and screenshots', async ({ page, lab }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(lab.url);
  await expect(page.getByRole('heading', { name: 'Сегодня', exact: true })).toBeVisible();
  await expect(page.getByText('Получи сводку Multica', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/history/s01/screenshots/s01-today-desktop.png' });
  await page.getByRole('button', { name: 'Открыть урок', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Brownfield Context Recovery' })).toBeVisible();
  await expect(page.locator('.lesson-header').getByText('Учебная цель', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/history/s01/screenshots/s01-workspace-desktop.png' });
  await page.getByRole('link', { name: 'Термины и дополнительное чтение', exact: true }).click();
  const term = page.locator('summary').filter({ hasText: 'SDD' }); await term.focus(); await page.keyboard.press('Enter');
  await expect(page.getByText('In our SDD workflow', { exact: false })).toBeVisible();
  await expect(page.getByText('Spec-Driven Development', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('answers, notes, tasks and reading position survive browser reload and server restart', async ({ page, request, lab }) => {
  await page.goto(lab.url);
  await page.getByLabel('Где продолжить', { exact: true }).fill('Test fixture: review one unknown.');
  await saved(request, lab.url, 'stop-note', 'Test fixture: review one unknown.');
  await page.goto(`${lab.url}/#/lesson`);
  await expect(page.getByLabel('Где продолжить')).toHaveCount(0);
  await page.getByLabel('Статус: Получи сводку Multica').selectOption('completed');
  // The task result is written under the task itself.
  await page.locator('#block-obtain-summary').getByLabel('Мой результат', { exact: true }).fill('Test fixture: summary link and two open claims.');
  await saved(request, lab.url, 'obtain-summary-result', 'Test fixture: summary link and two open claims.');
  await page.getByLabel('Мой ответ для интервью', { exact: true }).fill('Test fixture: verify selected claims and preserve provenance.');
  // The block heading names the reflection field; no second label repeats it.
  await page.getByRole('textbox', { name: 'После практики сохрани собственное рассуждение.', exact: true }).fill('Test fixture reflection.');
  await saved(request, lab.url, 'interview-answer', 'Test fixture: verify selected claims and preserve provenance.');
  await saved(request, lab.url, 'recovery-reflection', 'Test fixture reflection.');
  await saved(request, lab.url, 'obtain-summary', 'completed');
  await page.getByRole('link', { name: 'Как провести восстановление', exact: true }).click();
  await expect.poll(async () => (await (await request.get(`${lab.url}/api/bootstrap`)).json()).position?.sectionId).toBe('recovery-process');
  await lab.restart(); await page.reload();
  await expect(page.getByLabel('Мой ответ для интервью', { exact: true })).toHaveValue('Test fixture: verify selected claims and preserve provenance.');
  await expect(page.getByRole('textbox', { name: 'После практики сохрани собственное рассуждение.', exact: true })).toHaveValue('Test fixture reflection.');
  await expect(page.getByRole('textbox', { name: 'Материалы проверки', exact: true })).toBeVisible();
  await expect(page.getByLabel('Статус: Получи сводку Multica')).toHaveValue('completed');
  await expect(page.locator('#block-obtain-summary').getByLabel('Мой результат', { exact: true })).toHaveValue('Test fixture: summary link and two open claims.');
  await expect(page.locator('.lesson-outline a[aria-current]')).toHaveText('Как провести восстановление');
  await page.getByRole('link', { name: 'Сегодня', exact: true }).click();
  await expect(page.getByLabel('Где продолжить')).toHaveValue('Test fixture: review one unknown.');
  await expect(page.getByRole('heading', { name: 'Сверь одно или два важных утверждения' })).toBeVisible();
  await page.goBack();
  await expect(page.locator('.lesson-outline a[aria-current]')).toHaveText('Как провести восстановление');
});

test('competing tabs preserve the local draft and require explicit conflict resolution', async ({ page, context, request, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  const other = await context.newPage(); await other.goto(`${lab.url}/#/lesson`);
  await page.getByLabel('Мой ответ для интервью', { exact: true }).fill('Fixture from first tab');
  await saved(request, lab.url, 'interview-answer', 'Fixture from first tab');
  await other.getByLabel('Мой ответ для интервью', { exact: true }).fill('Fixture from second tab');
  await expect(other.getByRole('alert')).toContainText('Fixture from first tab');
  await expect(other.getByLabel('Мой ответ для интервью', { exact: true })).toHaveValue('Fixture from second tab');
  await other.getByRole('button', { name: 'Сохранить мой вариант' }).click();
  await saved(request, lab.url, 'interview-answer', 'Fixture from second tab');
  await other.close();
});

test('failed save keeps the draft across navigation, allows download and successful retry', async ({ page, request, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  await page.route('**/api/values', route => route.abort('failed'));
  await page.getByLabel('Мой ответ для интервью', { exact: true }).fill('Fixture unsaved draft');
  await expect(page.getByText('Сервер недоступен. Текст пока только в этой вкладке.')).toBeVisible();
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Скачать текст', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('interview-answer.txt');
  await page.getByRole('link', { name: 'Сегодня', exact: true }).click();
  await page.getByRole('button', { name: /Продолжить с места остановки|Открыть урок/ }).click();
  await expect(page.getByLabel('Мой ответ для интервью', { exact: true })).toHaveValue('Fixture unsaved draft');
  await page.unroute('**/api/values'); await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await saved(request, lab.url, 'interview-answer', 'Fixture unsaved draft');
});

test('responsive reflow, mobile navigation, free section access and screenshots', async ({ page, lab }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(lab.url);
    await expect(page.getByRole('heading', { name: 'Сегодня', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (width === 390) await page.screenshot({ path: 'docs/history/s01/screenshots/s01-today-mobile.png' });
    await page.getByRole('button', { name: /Открыть урок|Продолжить с места остановки/ }).click();
    await expect(page.getByRole('heading', { name: 'Brownfield Context Recovery', level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    if (width === 390) {
      await page.screenshot({ path: 'docs/history/s01/screenshots/s01-workspace-mobile.png' });
      await page.getByRole('button', { name: 'Открыть меню' }).click();
      await expect(page.getByRole('link', { name: 'Сегодня', exact: true })).toBeFocused();
      await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'Открыть меню' })).toBeFocused();
    }
    if (width < 1020) await page.getByLabel('Раздел урока').selectOption('assessment');
    else await page.getByRole('link', { name: 'Проверь понимание', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Проверь понимание', exact: true })).toBeInViewport();
  }
});

test('keyboard entry, light/dark themes and automated accessibility checks', async ({ page, lab }) => {
  await page.goto(lab.url); await expect(page.getByRole('heading', { name: 'Сегодня', exact: true })).toBeVisible(); await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'К содержимому' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  let audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole('button', { name: 'Включить тёмную тему' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: 'docs/history/s01/screenshots/s01-today-dark.png' });
  audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole('button', { name: 'Включить светлую тему' }).click();
  await page.getByRole('button', { name: /Открыть урок|Продолжить с места остановки/ }).click();
  await page.getByRole('link', { name: 'К содержимому' }).focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Brownfield Context Recovery', level: 1 })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();
  audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(audit.violations).toEqual([]);
});

test('user markup is inert text and unknown API mutations do not alter progress', async ({ page, request, lab }) => {
  await page.goto(`${lab.url}/#/lesson`);
  const markup = '<img src=x onerror="window.fixtureInjected=true"><script>window.fixtureInjected=true</script>';
  await page.getByLabel('Мой ответ для интервью', { exact: true }).fill(markup);
  await saved(request, lab.url, 'interview-answer', markup); await page.reload();
  await expect(page.getByLabel('Мой ответ для интервью', { exact: true })).toHaveValue(markup);
  expect(await page.evaluate(() => 'fixtureInjected' in window)).toBe(false);
  const response = await request.put(`${lab.url}/api/values`, { data: { key: 'interview-answer', value: 'untrusted', expectedVersion: 1, mutationId: crypto.randomUUID() } });
  expect(response.status()).toBe(403); await saved(request, lab.url, 'interview-answer', markup);
});
