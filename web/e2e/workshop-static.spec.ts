import { test, expect } from '@playwright/test';

import { fillBuilding, pay } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@soremo.local');
  await page.getByLabel('Пароль').fill('demo1234');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/account/);
});

test('архивный отчёт сохраняет редактор и заявки на сведения', async ({ page }) => {
  const id = await page.evaluate(() => {
    const key = 'soremo-demo-v1';
    const st = JSON.parse(localStorage.getItem(key)!);
    const id = crypto.randomUUID();
    st.reports.push({ id, building_id: 4, level: 'low', created_at: Date.now() - 15000 });
    localStorage.setItem(key, JSON.stringify(st));
    return id;
  });
  await page.goto(`/reports/${id}`);
  await expect(page.getByRole('heading', { name: 'Резюме', exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('link', { name: 'Проверить свою идею' }).click();
  await expect(page.getByLabel('Ставка аренды в месяц')).toBeEnabled();
  await page.getByLabel('Новая функция здания').selectOption('business_center');
  await expect(page.getByLabel('Доля: Офисы', { exact: true })).toHaveValue('62');
  await page.getByLabel('Доля: Офисы', { exact: true }).fill('52');
  await expect(page.getByLabel('Доля общих зон')).toHaveText(/32\s*%/);
  await page.getByLabel('Ставка аренды в месяц').fill('700');
  await page.getByLabel('Название варианта').fill('Проверка демо');
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Сохранить вариант', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Проверка демо/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Проверка демо/ })).toBeVisible();
  await page.getByRole('button', { name: 'Изменить копию «Проверка демо»' }).click();
  await expect(page.getByLabel('Доля: Офисы', { exact: true })).toHaveValue('52');
  await expect(page.getByLabel('Ставка аренды в месяц')).toHaveValue('700');
  await expect(page.getByLabel('Название варианта')).toHaveValue('Проверка демо — копия');
  await page.getByLabel('Доля: Офисы', { exact: true }).fill('95');
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeDisabled();
  await page.getByLabel('Доля: Офисы', { exact: true }).fill('42');
  await expect(page.getByRole('button', { name: 'Сохранить вариант', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Сохранить вариант', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Проверка демо — копия/ })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать сравнение CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('soremo-comparison.csv');
  const content = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(content).toContain('Проверка демо — копия');
  expect(content).toContain('Арендопригодная площадь, м²');
  expect(content).toContain('Офисы: 42%');
  await page.getByRole('link', { name: 'К отчёту', exact: true }).click();
  await expect(page.locator('#variants')).toContainText('Проверка демо');
  await page.getByRole('tab',{name:'Документы',exact:true}).click();
  const info = page.locator('#information');
  await info.getByRole('button',{name:'Добавить сведения'}).click();
  const chooser=page.getByRole('dialog',{name:'Какие сведения вам нужны?'});
  await chooser.getByRole('checkbox',{name:/Градостроительный план/}).check();
  await chooser.getByRole('button',{name:'Применить выбор'}).click();
  await page.getByRole('button', { name: 'Запросить стоимость' }).click();
  await expect(info.getByRole('status')).toContainText('Демо-запрос хранится в этом браузере');
  await page.reload();
  await expect(info.getByRole('status')).toContainText('Запрос сохранён: 1 позиция');
  await page.getByRole('button',{name:'Отменить запрос',exact:true}).click();
  await expect(info.locator('article')).toHaveCount(0);
  await page.reload();
  await expect(info.locator('article')).toHaveCount(0);
});

test('стандартный заказ требует исходные данные и не продаёт подписку', async ({ page }) => {
  await page.goto('/pricing?b=4');
  await expect(page.getByRole('radio')).toHaveCount(3);
  await expect(page.getByText('150 000 ₽').first()).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByLabel('Техническое состояние')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page).toHaveScreenshot(`order-${width}.png`, { animations: 'disabled', fullPage: true });
  }
  await expect(page.getByRole('button', { name: 'Перейти к оплате' })).toBeDisabled();
  await fillBuilding(page);
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Резюме', exact: true })).toBeVisible({ timeout: 20000 });
  await expect(page.getByText('2 сценария', { exact: true })).toBeVisible();
  await expect(page.getByText('Проверить свою идею')).toHaveCount(0);
  await expect(page.getByText('Влияние на окружение')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Арендопригодная площадь — 100 м²')).toBeVisible();
});

test('портфель сравнивает пять разных зданий и доступен в кабинете', async ({ page }) => {
  await page.goto('/pricing?product=portfolio&b=4');
  const addresses = await page.evaluate(async () => {
    const path = '/src/api/client.ts';
    const { api } = await import(path);
    return Promise.all([4,5,6,7,8].map(async id => (await api('/buildings/' + id)).address as string));
  });
  const pick = async (address: string) => {
    await page.getByRole('combobox', { name: 'Адрес или название здания' }).fill(address);
    await page.getByRole('option').filter({ hasText: address }).first().click();
  };
  await pick(addresses[0]!);
  await expect(page.getByRole('alert')).toContainText('уже в заказе');
  await fillBuilding(page);
  for (let i=1; i<5; i++) {
    await expect(page.getByRole('button', { name: 'Перейти к оплате' })).toBeDisabled();
    await pick(addresses[i]!);
    await fillBuilding(page, i);
  }
  await pay(page);
  await expect(page.getByRole('status')).toContainText('Все пять отчётов готовы', { timeout: 20000 });
  await expect(page.getByRole('row')).toHaveCount(6);
  await page.goto('/account?tab=portfolios');
  await page.getByRole('link', { name: 'Сравнить здания' }).click();
  await expect(page.getByRole('heading', { name: 'Сравнение зданий' })).toBeVisible();
});
