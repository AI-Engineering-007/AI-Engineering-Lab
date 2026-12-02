import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';

test('sidebar collapses with keyboard, retains navigation and preference, and keeps mobile labels', async ({ page, lab }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(lab.url);
  const sidebar = page.locator('#global-sidebar');
  const fullWidth = (await sidebar.boundingBox())!.width;
  const collapse = page.getByRole('button', { name: 'Свернуть боковое меню', exact: true });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await collapse.focus(); await page.keyboard.press('Enter');
  const expand = page.getByRole('button', { name: 'Развернуть боковое меню', exact: true });
  await expect(expand).toBeFocused(); await expect(expand).toHaveAttribute('aria-expanded', 'false');
  expect((await sidebar.boundingBox())!.width).toBeLessThan(fullWidth);
  const lesson = sidebar.getByRole('link', { name: 'Текущий урок', exact: true });
  await expect(lesson).toHaveAttribute('title', 'Текущий урок');
  await lesson.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Brownfield Context Recovery', level: 1 })).toBeVisible();
  await expect(lesson).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  for (const width of [768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Включить тёмную тему' }).click();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([]);
    await page.screenshot({ path: `docs/history/s01/screenshots/s01-sidebar-collapsed-${theme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(expand).not.toBeVisible();
  await page.getByRole('button', { name: 'Открыть меню', exact: true }).click();
  await expect(sidebar.locator('.brand-name')).toBeVisible();
  await expect(sidebar.locator('.nav-label').filter({ hasText: 'Текущий урок' })).toBeVisible();
  await page.screenshot({ path: 'docs/history/s01/screenshots/s01-mobile-menu.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Открыть меню', exact: true })).toBeFocused();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expand.focus(); await page.keyboard.press('Space');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(sidebar.locator('.nav-label').filter({ hasText: 'Текущий урок' })).toBeVisible();
  await page.reload(); await expect(collapse).toHaveAttribute('aria-expanded', 'true');
});
