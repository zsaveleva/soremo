import { expect, test } from '@playwright/test';
import { asAdmin, signUp } from './helpers';

// ТЗ 4.4 и 4.5: документ и новый объект проходят модерацию и меняют продукт для пользователя.
test('собственник добавляет документы без оплаты, новый объект появляется на карте', async ({ browser }) => {
  const user = await browser.newPage();
  await signUp(user, 'Собственник');
  // Выбираем здание без документов.
  const res = await user.request.get('/api/v1/buildings?bbox=29.42,59.63,30.76,60.25&zoom=14&has_docs=false&function=industrial');
  const all = (await res.json()).features.filter((f: { properties: { is_demo: boolean } }) => !f.properties.is_demo);
  const target = all[Math.floor(Math.random() * all.length)];
  const address: string = target.properties.address;
  await user.goto(`/map?b=${target.id}`);
  await expect(user.getByRole('heading', { name: address })).toBeVisible();
  await user.getByRole('link', { name: 'Загрузить документы' }).click();
  await user.locator('input[type=file]').setInputFiles('e2e/fixtures/techzaklyuchenie.pdf');
  await user.getByLabel('Тип документа').selectOption('survey');
  await user.getByLabel('Дата документа').fill('2024-03-14');
  await user.getByRole('checkbox', { name: /Подтверждаю, что я собственник/ }).check();
  await user.getByRole('button', { name: 'Отправить на проверку' }).click();
  await expect(user.getByText('Документ отправлен на проверку')).toBeVisible();
  await expect(user.getByRole('cell', { name: /На проверке/ })).toBeVisible();

  // Заявка на объект
  await user.goto('/objects/new');
  await user.getByLabel('Адрес').fill('Кожевенная линия, 40');
  await user.locator('[aria-label^="Карта: нажмите"]').click({ position: { x: 300, y: 300 } });
  await user.getByLabel('Год постройки').fill('1968');
  await user.getByLabel('Общая площадь').fill('5400');
  await user.getByLabel('Этажность').fill('3');
  await user.getByLabel('Исходное назначение').selectOption('industrial');
  await user.getByRole('button', { name: 'Отправить на проверку' }).click();
  await expect(user.getByRole('heading', { name: 'Заявка принята' })).toBeVisible();

  // Модерация
  const admin = await browser.newPage();
  await asAdmin(admin);
  await admin.getByRole('row', { name: new RegExp(address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).getByRole('button', { name: 'techzaklyuchenie.pdf' }).first().click();
  await expect(admin.getByTitle(/Превью/)).toBeVisible();
  await admin.getByRole('button', { name: 'Принять' }).click();
  await expect(admin.getByText('Принято, пользователь получил уведомление')).toBeVisible();
  await admin.getByRole('tab', { name: 'Заявки на объекты' }).click();
  await admin.getByRole('button', { name: 'Кожевенная линия, 40' }).first().click();
  await admin.getByRole('button', { name: 'Принять' }).click();
  await expect(admin.getByText('Принято, пользователь получил уведомление')).toBeVisible();

  // После модерации документ доступен в бесплатной карточке.
  await user.goto('/account?tab=objects');
  await expect(user.getByText(`Техническое обследование по адресу ${address} принято`, { exact: false })).toBeVisible();
  await expect(user.getByText(/Объект Кожевенная линия, 40 добавлен в базу/)).toBeVisible();
  await user.goto(`/map?b=${target.id}`);
  await expect(user.getByText('Принято документов: 1')).toBeVisible();
  await expect(user.getByRole('link', { name: 'Заказать отчёт' })).toBeVisible();
});
