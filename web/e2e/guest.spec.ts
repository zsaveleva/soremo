import { expect, test } from '@playwright/test';

// Гостю открыты три примера. Для остальных карточек нужен вход.
test('гость открывает карточку и пример отчёта', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Сценарии реновации советских нежилых зданий Петербурга')).toBeVisible();
  await page.getByRole('button', { name: 'Как это работает' }).click();
  await expect(page.getByText(/1–2 дня/)).toBeVisible();

  await page.getByRole('combobox').fill('дк кирова');
  await page.getByRole('option', { name: /Большой пр. В.О., 83/ }).click();
  await expect(page.getByRole('heading', { name: 'Большой пр. В.О., 83' })).toBeVisible();
  await expect(page).toHaveURL(/\/map\?b=\d+/);
  await page.getByRole('link', { name: 'Открыть пример отчёта' }).click();
  await expect(page.getByRole('heading', { name: 'Резюме' })).toBeVisible();
  await expect(page.getByText('Пример отчёта').first()).toBeVisible();
  await page.getByRole('tab', { name: /Сценарии/ }).click();
  await expect(page.getByText('Деловой центр с конгресс-залом', { exact: true }).first()).toBeVisible();

  await page.goto('/map?b=4');
  await expect(page.getByText('Карточка здания бесплатна')).toBeVisible();
  await expect(page.getByLabel('Главное об объекте')).toHaveCount(0);
  const card = await (await page.request.get('/api/v1/buildings/4')).json();
  expect(card.locked).toBe(true);
  expect(card.context).toBeUndefined();
  await expect(page.getByRole('link', { name: 'Зарегистрироваться' })).toBeVisible();
});
