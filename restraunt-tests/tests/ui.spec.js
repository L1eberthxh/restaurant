import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const xlsxFixture = fileURLToPath(
  new URL('./fixtures/clients-empty-phone.xlsx', import.meta.url),
);

function uniqueName(prefix) {
  return `${prefix}-PW-${Date.now().toString(36)}`;
}

async function createClient(page, name = uniqueName('Клиент')) {
  await page.goto('/clients/create');
  await page.locator('#name').fill(name);
  await page.locator('#phone').fill('79990000001');
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page).toHaveURL(/\/clients$/);

  return name;
}

async function createDish(page, name = uniqueName('Блюдо'), price = '350') {
  await page.goto('/dishes/create');
  await page.locator('#name').fill(name);
  await page.locator('#price').fill(price);
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page).toHaveURL(/\/dishes$/);
  return name;
}

async function createOrder(page, clientName, dishName) {
  await page.goto('/orders/create');

  const clientOption = page.locator('#client_id option').filter({ hasText: clientName }).first();
  const clientValue = await clientOption.getAttribute('value');
  expect(clientValue, `Не найден клиент «${clientName}» в списке`).not.toBeNull();
  await page.locator('#client_id').selectOption(clientValue);

  const dishLabel = page.locator('label.check').filter({ hasText: dishName }).first();
  await dishLabel.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page).toHaveURL(/\/orders(?:\?.*)?$/);
}

test.describe('UI-тесты проекта restaurant', () => {
  test('01. Нельзя удалить блюдо, которое уже используется в заказе', async ({ page }) => {
    const client = await createClient(page);
    const dish = await createDish(page);
    await createOrder(page, client, dish);

await page.goto('/dishes');

const dishRow = page.locator('tbody tr').filter({ hasText: dish });

while (await dishRow.count() === 0) {
  const nextPage = page.getByRole('link', { name: /Далее/ });

  if (await nextPage.count() === 0 || !(await nextPage.isVisible())) {
    break;
  }

  await nextPage.click();
}

await expect(dishRow).toBeVisible();

    page.once('dialog', dialog => dialog.accept());
    await dishRow.getByRole('button', { name: 'Удалить' }).click();

   // Проверяем, что блюдо действительно защищено от удаления
  // Проверяем сообщение об отказе в удалении
await expect(page.getByRole('alert')).toContainText(
  'Запись используется в заказах.',
);

// После перенаправления ищем блюдо повторно
// поскольку приложение возвращает на первую страницу меню
await page.goto('/dishes');

const dishAfterDelete = page.locator('tbody tr').filter({ hasText: dish });

while (await dishAfterDelete.count() === 0) {
  const nextPage = page.getByRole('link', { name: /Далее/ });

  if (await nextPage.count() === 0 || !(await nextPage.isVisible())) {
    break;
  }

  await nextPage.click();
}

await expect(dishAfterDelete).toBeVisible();
  });

  test('02. Новое блюдо отображается в форме создания заказа', async ({ page }) => {
    const dish = await createDish(page);
    await page.goto('/orders/create');

    await expect(
      page.locator('label.check').filter({ hasText: dish }).first(),
    ).toBeVisible();
  });

  test('03. Созданный заказ можно изменить', async ({ page }) => {
    const client1 = await createClient(page);
    const client2 = await createClient(page);
    const dish = await createDish(page);
    await createOrder(page, client1, dish);

    await page.goto('/orders');
    const orderRow = page.locator('tbody tr').filter({ hasText: client1 }).filter({ hasText: dish }).first();
    await expect(orderRow).toBeVisible();
    await orderRow.getByRole('link', { name: 'Изменить' }).click();

    const option = page.locator('#client_id option').filter({ hasText: client2 }).first();
    const client2Value = await option.getAttribute('value');
    expect(client2Value).not.toBeNull();
    await page.locator('#client_id').selectOption(client2Value);
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page).toHaveURL(/\/orders(?:\?.*)?$/);
    const updatedRow = page.locator('tbody tr').filter({ hasText: client2 }).filter({ hasText: dish }).first();
    await expect(updatedRow).toBeVisible();
  });

  test('04. Сервер проверяет максимальную длину названия блюда', async ({ page }) => {
    await page.goto('/dishes/create');
    const tooLongName = `DISH-${'X'.repeat(151)}`;

    // Снимаем HTML-ограничение, чтобы проверить именно серверную валидацию
    await page.locator('#name').evaluate(element => element.removeAttribute('maxlength'));
    await page.locator('#name').fill(tooLongName);
    await page.locator('#price').fill('250');
    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(/150/);
  });

  test('05. В заказах появляется пагинация после добавления более 15 записей', async ({ page }) => {
    const client = await createClient(page);
    const dish = await createDish(page);

    for (let i = 0; i < 16; i += 1) {
      await createOrder(page, client, dish);
    }

    await page.goto('/orders');
    const pagination = page.getByRole('navigation', { name: 'Страницы списка' });
    await expect(pagination).toBeVisible();
    await expect(pagination).toContainText(/Страница 1 из \d+/);
    await pagination.getByRole('link', { name: /Далее/ }).click();
    await expect(page.getByRole('navigation', { name: 'Страницы списка' })).toContainText(/Страница 2 из \d+/);
  });

  test('06. При длинном названии блюда цена остаётся доступной в форме заказа', async ({ page }) => {
    const client = await createClient(page);
    const dish = await createDish(page, `Длинное-${'Название'.repeat(10)}`, '9876');
    await page.goto('/orders/create');

    const label = page.locator('label.check').filter({ hasText: dish }).first();
    await expect(label).toBeVisible();
    await expect(label).toContainText('9876');

    const dimensions = await label.evaluate(element => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(
      dimensions.scrollWidth,
      'Содержимое пункта с блюдом должно помещаться по ширине без обрезания цены',
    ).toBeLessThanOrEqual(dimensions.clientWidth + 2);
    await expect(page.locator('#client_id')).toBeVisible();
    expect(client).toBeTruthy();
  });

  test('07. Длинное название и цена не должны обрезаться в списке блюд заказа', async ({ page }) => {
    const dish = await createDish(page, `ОченьДлинноеНазвание-${'Блюдо'.repeat(20)}`, '12345');
    await page.goto('/orders/create');

    const label = page.locator('label.check').filter({ hasText: dish }).first();
    await expect(label).toBeVisible();
    await expect(label).toContainText('12345');

    const dimensions = await label.evaluate(element => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(
      dimensions.scrollWidth,
      'Название не должно вытеснять цену за пределы видимой области',
    ).toBeLessThanOrEqual(dimensions.clientWidth + 2);
  });

  test('08. Новый заказ должен располагаться после ранее созданных заказов', async ({ page }) => {
    const client = await createClient(page);
    const dish = await createDish(page);

    await createOrder(page, client, dish);
    const olderOrderMarker = `OLD-${Date.now().toString(36)}`;
    // Создаём отдельную пару заказов с разными клиентами, чтобы однозначно найти строки
    const olderClient = await createClient(page, olderOrderMarker);
    await createOrder(page, olderClient, dish);

    const newerClient = await createClient(page, `NEW-${Date.now().toString(36)}`);
    await createOrder(page, newerClient, dish);

    await page.goto('/orders');
    const rows = page.locator('tbody tr');
    const positions = await rows.evaluateAll((elements, names) => ({
      olderIndex: elements.findIndex(row => row.innerText.includes(names.olderClient)),
      newerIndex: elements.findIndex(row => row.innerText.includes(names.newerClient)),
    }), { olderClient, newerClient });

expect(positions.newerIndex, 'Новый заказ должен присутствовать в списке').toBeGreaterThanOrEqual(0);
expect(positions.olderIndex, 'Старый заказ должен присутствовать в списке').toBeGreaterThanOrEqual(0);
expect(positions.newerIndex, 'Новый заказ должен быть выше старого').toBeLessThan(positions.olderIndex);
  });

  test('09. У больших и маленьких заказов доступны правильные действия', async ({ page }) => {
    const longClient = await createClient(page);
    const shortClient = await createClient(page);
    const longDish = await createDish(page, `БольшоеБлюдо-${'ОченьДлинное'.repeat(9)}`, '99999');
    const shortDish = await createDish(page, 'МаленькоеБлюдо', '100');

    await createOrder(page, longClient, longDish);
    await createOrder(page, shortClient, shortDish);
    await page.goto('/orders');

    const longRow = page.locator('tbody tr').filter({ hasText: longClient }).first();
    const shortRow = page.locator('tbody tr').filter({ hasText: shortClient }).first();

    await expect(longRow).toContainText(longDish);
    await expect(shortRow).toContainText(shortDish);
    await expect(longRow.getByRole('link', { name: 'Изменить' })).toBeVisible();
    await expect(longRow.getByRole('button', { name: 'Удалить' })).toBeVisible();
    await expect(shortRow.getByRole('link', { name: 'Изменить' })).toBeVisible();
    await expect(shortRow.getByRole('button', { name: 'Удалить' })).toBeVisible();
  });

  test('10. При импорте XLSX пустой phone должен сохраняться как NULL', async ({ page }) => {
    const importedClient = 'Импорт-PW-placeholder';
    await page.goto('/excel');

    await page.locator('#workbook-clients').setInputFiles(xlsxFixture);
    await page.getByRole('button', { name: 'Импортировать' }).first().click();

    await page.goto('/clients');
    const importedRow = page.locator('tbody tr').filter({ hasText: importedClient }).first();
    await expect(importedRow).toBeVisible();
    await expect(importedRow.locator('td').nth(2)).toBeEmpty();
  });
});