import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BuildingCard, Report, InformationRequest } from '../src/api/types';
import { assess } from '../src/api/staticEngine';
import { freshness, INFORMATION } from '../src/features/information/catalogue';

const feature = JSON.parse(readFileSync(new URL('../../seed/buildings.geojson', import.meta.url), 'utf8')).features[0];
const building: BuildingCard = { ...feature.properties, id: 1, geometry: feature.geometry, center: [30.26, 59.94], source: 'base', year_source: 'generated', my_report_id: 'information-test',
  context: { metro_name: 'Нарвская', metro_dist_m: 600, transit_index: 71, social_500m: 25, commercial_density: 64, business_activity: 35 },
  accuracy: { level: 'low', docs_pending: 0, docs_accepted: 3 },
};
const user = { id: 'owner', email: 'owner@example.test', type: 'individual', segment: 'owner', role: 'user', company_name: null, phone: null };
const screenshotStyle = fileURLToPath(new URL('./screenshot.css', import.meta.url));
const fixture: Report = { id: 'information-test', kind: 'user', status: 'ready', accuracy_level: 'low', engine_version: 'mock-test', created_at: '2026-11-27T09:00:00Z', finished_at: '2026-11-27T09:00:00Z', refined: false, building, result: assess(building, 'low'), can_share: true, information_as_of: '2026-11-27', dossier: [
  { id: 'urban', file_name: 'gpzu.pdf', mime: 'application/pdf', kind: 'urban_plan', issued_on: '2021-01-15', own: true, details: { issuer: 'Архив собственника' } },
  { kind: 'network_tu', issued_on: '2024-10-01', own: true, details: { resource: 'electricity', issuer: 'Сетевая организация', capacity: '150 кВт', valid_until: '2025-10-01' } },
  { kind: 'technical_passport', issued_on: '2026-11-01', own: true, details: { issuer: 'БТИ' } },
] };

test('даты и срок действия имеют приоритет над наличием документа', () => {
  const item = INFORMATION[0]!;
  expect(freshness(undefined, item, '2026-11-27').label).toBe('Не получено');
  expect(freshness({issued_on:'',details:{}}, item, '2026-11-27').label).toBe('Дата неизвестна');
  expect(freshness(fixture.dossier![0], item, '2026-11-27').label).toBe('Требует актуализации');
  expect(freshness(fixture.dossier![1], item, '2026-11-27').label).toBe('Срок действия истёк');
  expect(freshness(fixture.dossier![2], item, '2026-11-27').label).toBe('Нужна сверка изменений');
  expect(freshness({ issued_on: '2030-01-01', details: {} }, item, '2026-11-27').outdated).toBeTruthy();
});

test('досье, выбор допов, заявка и снимки мобильного и настольного отчёта', async ({ page }) => {
  let request: InformationRequest | undefined;
  await page.context().addCookies([{ name: 'soremo_session', value: '1', url: 'http://127.0.0.1:53183' }]);
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ json: { access_token: 'test', user, access: null } });
    if (path === '/api/v1/me') return route.fulfill({ json: { user, access: null, notifications: [] } });
    if (path === '/api/v1/documents/urban/file') return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.4\n%%EOF' });
    if (path.endsWith('/information-request')) {
      if (route.request().method() === 'DELETE') { request=undefined; return route.fulfill({status:204}); }
      request = { items: route.request().postDataJSON().items, created_at: '2026-11-27T10:00:00Z' };
      return route.fulfill({ status: 201, json: request });
    }
    if (path === '/api/v1/reports/information-test') return route.fulfill({ json: { ...fixture, information_request: request } });
    return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Не найдено' } } });
  });
  await page.goto('/reports/information-test');
  await page.getByRole('tab',{name:'Документы',exact:true}).click();
  const info = page.locator('#information');
  await expect(info.getByLabel('Состав выбранных сведений')).toContainText('3 документа получено');
  // Irrelevant absent documents do not appear in the report by default.
  await expect(info.getByText('Кадастровый план / выписка ЕГРН',{exact:true})).toHaveCount(0);
  await expect(info.getByText('Газоснабжение: технические условия',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Запросить стоимость'})).toHaveCount(0);
  const urban = info.locator('article').filter({hasText:'Градостроительный план (ГПЗУ)'});
  await expect(urban.getByText('Требует актуализации',{exact:true})).toBeVisible();
  await urban.locator('summary').click();
  await urban.getByRole('button',{name:'Открыть документ'}).click();
  await expect(page.getByRole('dialog').getByRole('link',{name:'Скачать исходный файл'})).toBeVisible();
  await page.getByRole('dialog').getByLabel('Закрыть',{exact:true}).click();
  await urban.locator('summary').click();
  await info.getByRole('button',{name:'Добавить сведения'}).click();
  const chooser = page.getByRole('dialog',{name:'Какие сведения вам нужны?'});
  await chooser.getByRole('checkbox',{name:/Кадастровый план/}).check();
  await chooser.getByRole('button',{name:'Сети',exact:true}).click();
  await chooser.getByRole('button',{name:'Газ',exact:true}).click();
  await chooser.getByRole('checkbox',{name:/Газоснабжение: технические условия/}).check();
  await expect(chooser.getByRole('checkbox',{name:/Газоснабжение: договор/})).not.toBeChecked();
  await expect(chooser).not.toContainText('Сложное получение · По запросу');
  await chooser.getByRole('button',{name:'Применить выбор'}).click();
  await expect(info.locator('article')).toHaveCount(5);
  await expect(info.getByText('Газоснабжение: договор присоединения',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Запросить стоимость'}).click();
  await expect(info.getByRole('status')).toContainText('Запрос сохранён: 2 позиции');
  expect(request?.items).toEqual(['cadastral_plan','network_tu:gas']);
  await page.reload();
  await expect(page.getByRole('tab',{name:'Документы',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(info.getByRole('status')).toContainText('Запрос сохранён: 2 позиции');
  for (const width of [390,1440]) {
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expect(info).toHaveScreenshot(`information-${width}.png`,{animations:'disabled',maxDiffPixelRatio:0,stylePath: screenshotStyle});
    await info.getByRole('button',{name:'Добавить сведения'}).click();
    await chooser.getByRole('button',{name:'Сети',exact:true}).click();
    await chooser.getByRole('button',{name:'Газ',exact:true}).click();
    await expect(chooser).toHaveScreenshot(`information-chooser-${width}.png`,{animations:'disabled',maxDiffPixelRatio:0});
    await chooser.getByRole('button',{name:'Отмена',exact:true}).click();
  }
  // Unsubmitted choices are isolated: cancellation leaves the report unchanged.
  await info.getByRole('button',{name:'Добавить сведения'}).click();
  await chooser.getByRole('checkbox',{name:/Газоснабжение: технические условия/}).uncheck();
  await chooser.getByRole('button',{name:'Отмена',exact:true}).click();
  await expect(info.locator('article')).toHaveCount(5);
  await page.getByRole('button',{name:'Отменить запрос',exact:true}).click();
  await expect(info.locator('article')).toHaveCount(3);
  await page.reload();
  await expect(info.locator('article')).toHaveCount(3);
  await expect(page.getByRole('button',{name:'Запросить стоимость'})).toHaveCount(0);

});

test('собственник загружает сетевой документ с датами, источником и лимитом', async ({ page }) => {
  let uploaded = false;
  await page.context().addCookies([{ name: 'soremo_session', value: '1', url: 'http://127.0.0.1:53183' }]);
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ json: { access_token: 'test', user, access: null } });
    if (path === '/api/v1/me') return route.fulfill({ json: { user, access: null, notifications: [] } });
    if (path === '/api/v1/buildings/1') return route.fulfill({ json: building });
    if (path === '/api/v1/buildings/1/documents') {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataBuffer()!.toString();
        for (const value of ['network_tu', 'gas', '2020-01-01', '2021-01-01', 'Сетевая организация', '150 м³/ч', 'owner']) expect(body).toContain(value);
        uploaded = true;
        return route.fulfill({ status: 201, json: { id: 'doc' } });
      }
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/objects/1/documents?report=information-test&kind=network_tu&resource=gas');
  await page.locator('input[type=file]').setInputFiles('e2e/fixtures/techzaklyuchenie.pdf');
  await expect(page.getByLabel('Тип документа')).toHaveValue('network_tu');
  await expect(page.getByLabel('Инженерная сеть')).toHaveValue('gas');
  await page.getByLabel('Дата документа', { exact: true }).fill('2020-01-01');
  await page.getByLabel('Кем выдан документ').fill('Сетевая организация');
  await page.getByLabel('Действует до (если указано)').fill('2021-01-01');
  await page.getByLabel('Максимальный расход газа, м³/ч').fill('150 м³/ч');
  await expect(page.getByRole('button', { name: 'Отправить на проверку' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Подтверждаю, что я собственник/ }).check();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
    await expect(page.locator('main')).toHaveScreenshot(`owner-documents-${width}.png`, { animations: 'disabled', maxDiffPixelRatio: 0, stylePath: screenshotStyle });
  }
  await page.getByRole('button', { name: 'Отправить на проверку' }).click();
  await expect(page.getByText('Документ отправлен на проверку', { exact: true })).toBeVisible();
  expect(uploaded).toBeTruthy();
});


test('карточка карты показывает главное, источники открываются отдельно', async ({ page }, testInfo) => {
  await page.route('**/api/v1/**', async (route) => {
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/v1/buildings/1') return route.fulfill({json:building});
    if(path==='/api/v1/buildings') return route.fulfill({json:{type:'FeatureCollection',features:[]}});
    if(path==='/api/v1/cities') return route.fulfill({json:[{slug:'spb',name:'Санкт-Петербург',bbox:[29.42,59.63,30.76,60.25]}]});
    if(path==='/api/v1/demo/buildings') return route.fulfill({json:[]});
    return route.fulfill({status:404});
  });
  for(const width of [390,1440]) {
    await page.setViewportSize({width,height:900});
    await page.goto('/map?b=1');
    const card=page.getByRole('complementary',{name:building.address});
    await expect(card.getByLabel('Главное об объекте')).toBeVisible();
    if(width===390) await card.getByRole('button',{name:'Развернуть карточку',exact:true}).click();
    await expect(card.locator('details[open]')).toHaveCount(0);
    await expect(card.getByLabel('Главное об объекте').locator('dd')).toHaveCount(4);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
    await card.screenshot({path:testInfo.outputPath(`map-card-${width}.png`),animations:'disabled'});
    await card.getByRole('button',{name:'Источники и даты',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'Паспорт: источники и даты'})).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('table')).toBeVisible();
    await page.getByRole('dialog').getByLabel('Закрыть',{exact:true}).click();
  }
});

test('рукописный план можно отправить с неизвестной датой', async ({ page }) => {
  let uploaded = false;
  await page.context().addCookies([{ name: 'soremo_session', value: '1', url: 'http://127.0.0.1:53183' }]);
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/refresh')) return route.fulfill({ json: { access_token: 'test', user, access: null } });
    if (path === '/api/v1/me') return route.fulfill({ json: { user, access: null, notifications: [] } });
    if (path === '/api/v1/buildings/1') return route.fulfill({ json: building });
    if (path === '/api/v1/buildings/1/documents') {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataBuffer()!.toString();
        expect(body).toContain('name="date_unknown"\r\n\r\ntrue');
        expect(body).toContain('name="source_form"\r\n\r\nhandwritten');
        expect(body).toContain('name="issued_on"\r\n\r\n\r\n');
        uploaded = true;
        return route.fulfill({status:201,json:{id:'paper'}});
      }
      return route.fulfill({json:[]});
    }
    return route.fulfill({status:404});
  });
  await page.goto('/objects/1/documents?kind=urban_plan');
  await page.locator('input[type=file]').setInputFiles('public/demo-documents/skorokhod-gpzu-mock.png');
  await page.getByLabel('Вид оригинала').selectOption('handwritten');
  await expect(page.getByRole('img',{name:'Предпросмотр бумажного оригинала'})).toBeVisible();
  await page.getByRole('checkbox',{name:'Дата не указана или не читается'}).check();
  await expect(page.getByLabel('Дата документа',{exact:true})).toBeDisabled();
  await page.getByRole('checkbox',{name:/Подтверждаю, что я собственник/}).check();
  await expect(page.getByRole('button',{name:'Отправить на проверку'})).toBeEnabled();
  await page.getByRole('button',{name:'Отправить на проверку'}).click();
  await expect(page.getByText('Документ отправлен на проверку',{exact:true})).toBeVisible();
  expect(uploaded).toBeTruthy();
});
