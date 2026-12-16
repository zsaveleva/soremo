import { expect, test } from '@playwright/test';

import { fillBuilding, pay } from './helpers';

test('регистрация, данные заказчика, расширенный отчёт и PDF', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.ru`;

  // Регистрация
  await page.goto('/signup');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль').fill('password123');
  await page.getByText('Юрлицо', { exact: true }).click();
  await page.getByText('Инвестор', { exact: true }).click();
  await page.getByLabel(/Название компании/).fill('ООО «Нарвская застава»');
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();

  // Подтверждение email по ссылке из режима разработки
  await expect(page.getByRole('heading', { name: 'Проверьте почту' })).toBeVisible();
  await page.getByRole('link', { name: /verify\?token=/ }).click();
  await expect(page.getByRole('heading', { name: 'Кабинет' })).toBeVisible();

  await page.goto('/map?b=4');
  const address = await page.locator('#object-title').innerText();
  await page.getByRole('link', { name: 'Заказать отчёт' }).click();
  await page.getByRole('radio', { name: /Расширенный отчёт/ }).check();
  await expect(page.getByRole('button', { name: 'Перейти к оплате' })).toBeDisabled();
  await fillBuilding(page, 0, '999999999');
  await expect(page.getByRole('button', { name: 'Перейти к оплате' })).toBeDisabled();
  await fillBuilding(page, 0, '250,5');
  await pay(page);
  await expect(page.getByRole('heading', { name: 'Резюме' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Арендопригодная площадь — 250,5 м²')).toBeVisible();
  await expect(page.getByText('Проверить свою идею')).toHaveCount(0);
  await page.getByRole('tab', { name: /Сценарии/ }).click();
  await expect(page.getByRole('heading', { name: 'Сравнение сценариев' })).toBeVisible();
  await expect(page.getByText('Влияние на окружение')).toHaveCount(4);

  // PDF
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Скачать PDF' }).click();
  const file = await download;
  const path = await file.path();
  const fs = await import('node:fs');
  const head = fs.readFileSync(path!).subarray(0, 5).toString();
  expect(head).toBe('%PDF-');
  expect(fs.statSync(path!).size).toBeGreaterThan(30_000);

  await page.goto('/account?tab=objects');
  await expect(page.getByText(address, { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Расширенный отчёт' })).toBeVisible();
});
