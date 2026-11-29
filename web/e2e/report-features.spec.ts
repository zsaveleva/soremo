import { test, expect, type BrowserContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { BuildingCard, EngineOutput, Report } from '../src/api/types';
import { annotateStatic } from '../src/api/staticAnalysis';

const fc = JSON.parse(readFileSync(new URL('../../seed/buildings.geojson', import.meta.url), 'utf8'));
const feature = fc.features[0];
const b: BuildingCard = {
  ...feature.properties, id: 1, geometry: feature.geometry, center: [30.26, 59.94],
  source: 'base', name: feature.properties.name, year_source: 'generated', my_report_id: null,
  context: { metro_name: 'Нарвская', metro_dist_m: 600, transit_index: 71, social_500m: 25, commercial_density: 64, business_activity: 35 },
  accuracy: { level: 'low', docs_pending: 0, docs_accepted: 0 },
  zones: { source: 'Демо-разметка', checked_on: '2026-11-23', demo: true,
    items: [{ code: 'szz', title: 'Санитарно-защитная зона предприятия', effect: 'restriction', note: 'Проверить режим зоны.' }] },
};
const raw = JSON.parse(readFileSync(new URL('../../seed/demo_reports/dk-kirova.json', import.meta.url), 'utf8'));
const output = annotateStatic(b, raw as EngineOutput);
const fixture: Report = { id: 'report-test', kind: 'user', status: 'ready', accuracy_level: 'low', engine_version: 'mock-test',
  created_at: '2026-11-23T09:00:00Z', finished_at: '2026-11-23T09:00:00Z', refined: false, building: b, result: output, can_share: true };
const user = { id: 'owner', email: 'owner@example.test', type: 'individual', segment: 'owner', role: 'user', company_name: null, phone: null };

test('статические пояснения сохраняют числа и не подтверждают демо-зоны', () => {
  const source = structuredClone(raw) as EngineOutput;
  source.scenarios.forEach((s) => { delete s.feasibility; delete s.evidence; });
  const before = source.scenarios.map((s) => s.economics);
  const explained = annotateStatic(b, source);
  expect(explained.scenarios.map((s) => s.economics)).toEqual(before);
  expect(explained.scenarios.every((s) => s.feasibility?.status !== 'feasible')).toBeTruthy();
  expect(explained.tech_risks?.length).toBeGreaterThan(0);
  expect(explained.next_steps?.length).toBeGreaterThan(0);
  expect(explained.scenarios[0]?.evidence?.confirmed.join(' ')).not.toContain('Зоны');
  expect(explained.scenarios[0]?.evidence?.missing.join(' ')).toContain('демонстрационная');
});

test('вкладки отчёта показывают нужный раздел, печать сохраняет все данные', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/**', async (route) => {
    if (new URL(route.request().url()).pathname === '/api/v1/shared/open-token')
      return route.fulfill({ json: { ...fixture, kind: 'shared', can_share: false } });
    return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Не найдено' } } });
  });
  await page.goto('/shared/open-token');
  await expect(page.getByRole('tab', { name: 'Обзор', exact: true })).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#information')).toBeHidden();
  await expect(page.locator('#scenarios')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Поделиться отчётом' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Объект', exact: true }).click();
  await page.getByText('Паспорт здания: источники и даты', { exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Оценка по эпохе застройки района', exact: false })).toBeVisible();
  await page.getByText('Паспорт здания: источники и даты', { exact: true }).click();
  await page.getByRole('tab', { name: /Сценарии/ }).click();
  await expect(page.locator('#scenario-1 details')).not.toHaveAttribute('open');
  await page.locator('#scenario-1 summary').click();
  await expect(page.getByRole('heading', { name: 'Проверка реализуемости' }).first()).toBeVisible();
  await page.locator('#scenario-1 summary').click();
  for (const width of [320,390,768,1440]) {
    await page.setViewportSize({ width,height:900 });
    for (const name of ['Обзор','Документы','Объект','Сценарии']) {
      await page.getByRole('tab', { name: name === 'Сценарии' ? /Сценарии/ : name, exact: name !== 'Сценарии' }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    }
    await page.getByRole('tab',{name:'Обзор',exact:true}).click();
    await page.screenshot({path:testInfo.outputPath(`report-overview-${width}.png`),fullPage:true});
  }
  // Deep links select the right tab and open the requested scenario.
  await page.goto('/shared/open-token#scenario-2');
  await expect(page.getByRole('tab',{name:/Сценарии/})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#scenario-2 details')).toHaveAttribute('open','');
  await page.getByRole('tab',{name:'Документы',exact:true}).click();
  await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  await expect(page.locator('article details:not([open])')).toHaveCount(0);
  await page.emulateMedia({media:'print'});
  await expect(page.locator('#summary')).toBeVisible();
  await expect(page.locator('#object')).toBeVisible();
  await expect(page.locator('#scenarios')).toBeVisible();
  await page.pdf({path:testInfo.outputPath('report.pdf'),preferCSSPageSize:true,printBackground:true});
  await page.emulateMedia({media:'screen'});
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#summary')).toBeHidden();
  await expect(page.locator('#object details')).not.toHaveAttribute('open');
});

test('владелец создаёт и отзывает ссылку, гость получает отказ после отзыва', async ({ page, browser }, testInfo) => {
  let opened = false;
  const token = 'test-share-token-123456789';
  const sh = { token, shared_at: '2026-11-23T09:00:00Z' };
  const mock = async (context: BrowserContext) => {
    await context.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/auth/refresh')) return route.fulfill({ json: { access_token: 'test', user, access: null } });
      if (path === '/api/v1/me') return route.fulfill({ json: { user, access: null, notifications: [] } });
      if (path === '/api/v1/reports/report-test/share') {
        if (route.request().method() === 'DELETE') { opened = false; return route.fulfill({ status: 204 }); }
        opened = true;
        return route.fulfill({ json: sh });
      }
      if (path === '/api/v1/reports/report-test') return route.fulfill({ json: { ...fixture, share: opened ? sh : undefined } });
      if (path === `/api/v1/shared/${token}` && opened) return route.fulfill({ json: { ...fixture, kind: 'shared' } });
      return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Владелец закрыл доступ к отчёту.' } } });
    });
  };
  await page.context().addCookies([{ name: 'soremo_session', value: '1', url: 'http://127.0.0.1:53183' }]);
  await mock(page.context());
  await page.goto('/reports/report-test');
  await page.getByRole('button', { name: 'Поделиться отчётом' }).click();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').screenshot({ path: testInfo.outputPath(`share-${width}-closed.png`) });
  }
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await expect(page.getByLabel('Ссылка на отчёт')).toHaveValue(`http://127.0.0.1:53183/shared/${token}`);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
    expect(await page.getByRole('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth)).toBeTruthy();
    await page.getByRole('dialog').screenshot({ path: testInfo.outputPath(`share-${width}-open.png`) });
  }
  const guest = await browser.newContext();
  try {
    await mock(guest);
    const viewer = await guest.newPage();
    await viewer.goto(`/shared/${token}`);
    await expect(viewer.getByRole('heading', { name: b.address, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Закрыть доступ', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Создать ссылку' })).toBeVisible();
    await viewer.reload();
    await expect(viewer.getByRole('heading', { name: 'Ссылка не действует' })).toBeVisible();
    await expect(viewer.getByRole('heading', { name: b.address, exact: true })).toHaveCount(0);
    for (const width of [390, 768, 1440]) {
      await viewer.setViewportSize({ width, height: 900 });
      expect(await viewer.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
      await viewer.screenshot({ path: testInfo.outputPath(`revoked-${width}.png`) });
    }
  } finally { await guest.close(); }
});

test('редактор пересчитывает гипотезы, сохраняет и сравнивает варианты на всех экранах', async ({ page, browser }, testInfo) => {
  const { previewVariant, scenarioFunctions } = await import('../src/api/staticEngine');
  const { formatRubRange } = await import('../src/lib/format');
  let variants: import('../src/api/types').ScenarioVariant[] = [];
  let lastInput: { function_code: string; assumptions?: import('../src/api/types').ScenarioAssumptions } | undefined;
  const mock = async (context: BrowserContext) => context.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ json: { access_token: 'test', user, access: null } });
    if (path === '/api/v1/me') return route.fulfill({ json: { user, access: null, notifications: [] } });
    if (path === '/api/v1/scenario-functions') return route.fulfill({ json: scenarioFunctions() });
    if (path === '/api/v1/reports/report-test') return route.fulfill({ json: { ...fixture, variants } });
    if (path === '/api/v1/shared/open-token') return route.fulfill({ json: { ...fixture, kind: 'shared', variants, can_share: false } });
    if (path === '/api/v1/reports/report-test/variants/preview' || (path === '/api/v1/reports/report-test/variants' && route.request().method() === 'POST')) {
      const body = route.request().postDataJSON();
      const scenario = previewVariant(b, 'low', body.function_code, body.assumptions, body.zoning_shares);
      if (path.endsWith('/preview')) { lastInput = body; return route.fulfill({ json: scenario }); }
      const v = { id: crypto.randomUUID(), name: body.name, scenario, created_at: '2026-11-24T09:00:00Z', engine_version: 'what-if-mock-test' };
      variants.push(v);
      return route.fulfill({ status: 201, json: v });
    }
    if (path.startsWith('/api/v1/reports/report-test/variants/') && route.request().method() === 'DELETE') {
      variants = variants.filter((v) => v.id !== path.split('/').at(-1));
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Не найдено' } } });
  });
  await page.context().addCookies([{ name: 'soremo_session', value: '1', url: 'http://127.0.0.1:53183' }]);
  await mock(page.context());
  await page.goto('/reports/report-test');
  await page.getByRole('link', { name: 'Проверить свою идею' }).click();
  await expect(page.getByLabel('Ставка аренды в месяц')).toBeEnabled();
  await expect(page.getByLabel('Новая функция здания').locator('option')).toHaveCount(10);
  await page.getByLabel('Новая функция здания').selectOption('aparthotel');
  await expect(page.getByLabel('Ставка аренды в месяц')).not.toHaveValue('');
  await page.getByLabel('Ставка аренды в месяц').fill('500');
  await page.getByLabel('Заполняемость', { exact: true }).fill('0');
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeDisabled();
  await page.getByLabel('Заполняемость', { exact: true }).fill('70');
  await page.getByLabel('Название варианта').fill('Осторожный прогноз');
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeEnabled();
  expect(lastInput?.function_code).toBe('aparthotel');
  expect(lastInput?.assumptions?.occupancy).toBe(0.7);
  const expected = previewVariant(b, 'low', lastInput!.function_code, lastInput!.assumptions);
  await expect(page.getByLabel('Экономика текущего варианта')).toContainText(formatRubRange(expected.economics.revenue_year_rub));
  await expect(page.getByText('Есть ограничение', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Сохранить вариант', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Осторожный прогноз/ })).toBeVisible();
  expect(variants[0]?.scenario.economics).toEqual(expected.economics);
  await page.getByLabel('Ставка аренды в месяц').fill('1500');
  await page.getByLabel('Название варианта').fill('Базовый спрос');
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Сохранить вариант', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Базовый спрос/ })).toBeVisible();
  await page.reload();
  await page.getByRole('checkbox', { name: /Осторожный прогноз/ }).check();
  await page.getByRole('checkbox', { name: /Базовый спрос/ }).check();
  await expect(page.getByRole('region', { name: 'Сравнение вариантов' }).getByRole('row')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeEnabled();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: testInfo.outputPath(`workshop-${width}.png`), fullPage: true });
  }
  const guest = await browser.newContext();
  try {
    await mock(guest);
    const viewer = await guest.newPage();
    await viewer.goto('/shared/open-token');
    await viewer.getByRole('tab', { name: /Сценарии/ }).click();
    await expect(viewer.getByRole('heading', { name: 'Варианты собственника' })).toBeVisible();
    await expect(viewer.locator('#variants')).toContainText('Осторожный прогноз');
    await expect(viewer.getByRole('link', { name: 'Проверить свою идею' })).toHaveCount(0);
    await viewer.pdf({ path: testInfo.outputPath('report-with-variants.pdf'), preferCSSPageSize: true });
  } finally { await guest.close(); }
  await page.getByRole('button', { name: 'Удалить вариант «Осторожный прогноз»' }).click();
  await expect(page.getByRole('checkbox', { name: /Осторожный прогноз/ })).toHaveCount(0);
  expect(variants).toHaveLength(1);
});

test('параметры браузерной модели сохраняют геометрию и дают тот же результат при повторе', async () => {
  const { previewVariant, scenarioFunctions } = await import('../src/api/staticEngine');
  for (const f of scenarioFunctions()) {
    const first = previewVariant(b, 'low', f.code);
    expect(previewVariant(b, 'low', f.code, first.assumptions)).toEqual(first);
    const a = { ...first.assumptions!, rent_rub_m2_month: first.assumptions!.rent_rub_m2_month / 2 };
    const changed = previewVariant(b, 'low', f.code, a);
    expect(changed.tep).toEqual(first.tep);
    expect(changed.feasibility).toEqual(first.feasibility);
    expect(changed.economics.revenue_year_rub.max).toBeLessThan(first.economics.revenue_year_rub.max);
  }
});

test('зонирование меняет площадь и выручку, сохраняет ограничения и не портит каталог', async () => {
  const { previewVariant, scenarioFunctions } = await import('../src/api/staticEngine');
  for (const level of ['low', 'mid', 'high'] as const) for (const f of scenarioFunctions()) {
    const base = previewVariant(b, level, f.code);
    const shares = base.zoning.map((z) => z.share);
    expect(previewVariant(b, level, f.code, base.assumptions, shares)).toEqual(base);
    shares[0]! -= 0.1;
    shares[shares.length - 1]! += 0.1;
    const custom = previewVariant(b, level, f.code, base.assumptions, shares);
    expect(custom.tep.after.area_rentable_m2).toBeLessThan(base.tep.after.area_rentable_m2);
    expect(custom.tep.after.area_total_m2).toBe(base.tep.after.area_total_m2);
    expect(custom.economics.revenue_year_rub.max).toBeLessThan(base.economics.revenue_year_rub.max);
    expect(custom.feasibility).toEqual(base.feasibility);
    expect(previewVariant(b, level, f.code, custom.assumptions, shares)).toEqual(custom);
    expect(previewVariant(b, level, f.code)).toEqual(base);
  }
  for (const shares of [[], [0.5], [0.52, 0.1, 0.06, 0.3], [0.9, 0.05, 0.04, 0.01], [0.1, 0.1, 0.1, 0.7], [NaN, 0.1, 0.1, 0.2]])
    expect(() => previewVariant(b, 'low', 'business_center', undefined, shares)).toThrow();
});

test('CSV сохраняет числа и защищает названия вариантов от формул Excel', async () => {
  const { comparisonCSV } = await import('../src/features/workshop/exportComparison');
  const scenario = output.scenarios[0]!;
  const csv = comparisonCSV(scenario, [{ id: 'x', name: '=1+1;"тест"', scenario, engine_version: 'test', created_at: '' }]);
  expect(csv.startsWith('\uFEFF')).toBeTruthy();
  expect(csv).toContain('"\'=1+1;""тест"""');
  expect(csv).toContain(String(scenario.economics.capex_rub.min));
  expect(csv).toContain('Предварительная оценка MockEngine');
});
