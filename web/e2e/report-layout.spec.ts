import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BuildingCard, Report } from '../src/api/types';
import { annotateStatic } from '../src/api/staticAnalysis';

const source = JSON.parse(readFileSync(new URL('../../seed/demo_reports/skorokhod.json', import.meta.url), 'utf8'));
const fc = JSON.parse(readFileSync(new URL('../../seed/buildings.geojson', import.meta.url), 'utf8'));
const feature = fc.features.find((f: { properties: { demo_slug: string } }) => f.properties.demo_slug === 'skorokhod');
const p = feature.properties;
const building: BuildingCard = { ...p, id: 2, source: 'base', geometry: feature.geometry, center: [30.317, 59.887], zones: null,
  context: { metro_name: p.metro_name, metro_dist_m: p.metro_dist_m, transit_index: p.transit_index, social_500m: p.social_500m, commercial_density: p.commercial_density, business_activity: p.business_activity },
  accuracy: { level: 'mid', docs_accepted: 0, docs_pending: 0 }, my_report_id: null };
const { dossier, information_as_of, mock_data, building_slug: _slug, engine_version, ...result } = source;
const report: Report = { id: 'demo-2', kind: 'demo', status: 'ready', created_at: '2026-12-02T09:00:00Z', finished_at: '2026-12-02T09:00:00Z',
  refined: true, accuracy_level: 'mid', engine_version, building, result: annotateStatic(building, result), dossier, information_as_of, mock_data };
const screenshotStyle = fileURLToPath(new URL('./screenshot.css', import.meta.url));

test('шапка и вкладки остаются доступны после прокрутки длинного отчёта', async ({ page }) => {
  await page.route('**/api/v1/demo/reports/2', route => route.fulfill({ json: report }));
  await page.goto('/demo/2');
  const header = page.getByRole('banner');
  const tabs = page.getByRole('tablist', { name: 'Разделы отчёта' });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole('tab', { name: 'Документы', exact: true }).click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const bottom of [false, true]) {
      await page.evaluate((bottom) => window.scrollTo(0, bottom ? document.documentElement.scrollHeight : window.innerHeight * 2), bottom);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(900);
      await expect.poll(() => header.evaluate(node => node.getBoundingClientRect().top)).toBe(0);
      const headerBottom = await header.evaluate(node => node.getBoundingClientRect().bottom);
      expect(Math.abs(await tabs.evaluate(node => node.getBoundingClientRect().top) - headerBottom)).toBeLessThan(1);
    }
    await page.getByRole('tab', { name: 'Объект', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Объект и контекст', exact: true })).toBeVisible();
    expect(await page.locator('#object').evaluate(node => node.getBoundingClientRect().top))
      .toBeGreaterThanOrEqual(await tabs.evaluate(node => node.getBoundingClientRect().bottom));
  }
});

test('демо и печатная страница работают с пустой датой сведений', async ({ page }) => {
  await page.route('**/api/v1/demo/reports/2', route => route.fulfill({ json: { ...report, information_as_of: '', dossier: [], mock_data: false } }));
  await page.goto('/demo/2');
  await expect(page.getByRole('heading', { name: 'Заставская ул., 33', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Документы', exact: true }).click();
  await expect(page.locator('#information')).toContainText('02.12.2026');
  await page.goto('/print/demo/2');
  await expect(page.locator('body')).toHaveAttribute('data-print-ready', '1');
  await expect(page.getByRole('heading', { name: 'Заставская ул., 33', exact: true })).toBeVisible();
});

test('полное мок-досье и отступы объекта в вебе и PDF', async ({ page }, testInfo) => {
  await page.route('**/api/v1/demo/reports/2', route => route.fulfill({ json: report }));
  await page.goto('/demo/2');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole('tab', { name: 'Обзор', exact: true }).click();
    const warnings = page.locator('#summary details').filter({ hasText: 'Допущения и предупреждения' });
    for (const open of [false, true]) {
      if (open) await warnings.locator('summary').click();
      const gap = await page.evaluate(() => document.querySelector('#technical h2')!.getBoundingClientRect().top - document.querySelector('#summary')!.getBoundingClientRect().bottom);
      expect(gap).toBeGreaterThanOrEqual(16);
      expect(gap).toBeLessThanOrEqual(28);
    }
    await warnings.locator('summary').click();
    await page.getByRole('tab', { name: 'Объект', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expect(page.locator('#object')).toHaveScreenshot(`object-${width}.png`, { animations: 'disabled', stylePath: screenshotStyle });
    await page.getByRole('tab', { name: 'Документы', exact: true }).click();
    await expect(page.locator('#information article')).toHaveCount(14);
    await expect(page.locator('#information')).toContainText('14 демо-документов');
    await expect(page.locator('#information')).toContainText('Обновить: 2');
    const paper = page.locator('#information article').filter({ hasText: 'Градостроительный план' });
    await expect(paper).toContainText('Бумага с рукописными записями');
    await expect(paper).toContainText('Требует разбора');
    await paper.locator('summary').click();
    await expect(paper).toContainText('Не разобрано');
    await expect(paper).toHaveScreenshot(`paper-plan-${width}.png`, { animations: 'disabled', stylePath: screenshotStyle });
    await paper.getByRole('button', { name: 'Открыть оригинал' }).click();
    await expect(page.getByRole('dialog').getByRole('link', { name: 'Скачать исходный файл' })).toBeVisible();
    await page.getByRole('dialog').getByLabel('Закрыть', { exact: true }).click();
    await paper.locator('summary').click();
    const gas = page.locator('#information article').filter({ hasText: 'Газоснабжение: технические условия' });
    await expect(gas).toContainText('Срок действия истёк');
    const electricity = page.locator('#information article').filter({ hasText: 'Электроснабжение: технические условия' });
    await electricity.locator('summary').click();
    await expect(electricity).toContainText('1 200 кВт');
    await expect(electricity).toContainText('MOCK-TU-ELECTRICITY-02');
    await expect(electricity.getByText('Файл принят модератором.', { exact: false })).toHaveCount(0);
    await electricity.locator('summary').click();
    await expect(page.locator('#information')).toHaveScreenshot(`complete-dossier-${width}.png`, { animations: 'disabled', stylePath: screenshotStyle });
  }
  await page.getByRole('button', { name: 'Добавить сведения' }).click();
  const chooser = page.getByRole('dialog', { name: 'Какие сведения вам нужны?' });
  const receivedPlan = chooser.getByRole('checkbox', { name: /Градостроительный план/ });
  await expect(receivedPlan).toBeEnabled();
  await receivedPlan.check();
  await chooser.getByRole('button', { name: 'Применить выбор' }).click();
  await expect(page.getByRole('region', { name: 'Выбор в примере' })).toContainText('Выбрано для обновления: 1');
  await page.getByRole('button', { name: 'Добавить сведения' }).click();
  await expect(receivedPlan).toBeChecked();
  await chooser.getByRole('button', { name: 'Отмена', exact: true }).click();
  await page.setViewportSize({ width: 1200, height: 1600 });
  await page.goto('/print/demo/2');
  await expect(page.locator('body')).toHaveAttribute('data-print-ready', '1');
  await expect(page.locator('#information article')).toHaveCount(14);
  await expect(page.locator('article details:not([open])')).toHaveCount(0);
  await page.pdf({ path: testInfo.outputPath('skorokhod-full-report.pdf'), preferCSSPageSize: true, printBackground: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="width:100%;padding:0 16mm;font:8px system-ui;color:#5C5A55;display:flex;justify-content:space-between"><span>SOREMO CITY</span><span>Стр. <span class="pageNumber"></span> из <span class="totalPages"></span></span></div>' });
});
