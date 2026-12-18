import { expect, test } from '@playwright/test'
import { addAccount, button, register } from './helpers'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('mobile navigation, private categories, valuations and statement review', async ({ page }) => {
  const tap = (name: string) => button(page, name).tap()
  const go = async (label: string) => {
    await tap('Меню')
    await page.getByRole('navigation').getByRole('button', { name: label, exact: true }).tap()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort())
  await page.goto('/')
  await register(page, 'phone@example.com')
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
  await go('Цели')
  await expect(page.getByText('Добавьте первую цель')).toBeVisible()
  expect(await page.locator('main').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
  await go('Счета')
  await addAccount(page, 'Card', '100')
  await go('Категории')
  await page.getByLabel('Название').fill('Учёба')
  await tap('🎓')
  await tap('Добавить')
  await expect(page.getByText('🎓 Учёба')).toBeVisible()
  await go('Операции')
  await tap('Добавить операцию')
  await expect(page.getByPlaceholder('0,00')).not.toBeFocused()
  const category = page.getByRole('combobox', { name: 'Категория', exact: true })
  await expect(category).toContainText('Учёба')
  expect(await page.locator('main').evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden')
  expect(
    await page
      .locator('form input:not([type=checkbox]),form select')
      .evaluateAll((fields) => fields.every((el) => parseFloat(getComputedStyle(el).fontSize) >= 16)),
  ).toBe(true)
  await page.getByPlaceholder('0,00').fill('5')
  await category.selectOption({ label: '🎓 Учёба' })
  await tap('Добавить')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await go('Активы')
  await tap('Новый актив')
  await page.getByLabel('Название').fill('Asset A')
  await page.getByLabel('Вложено').fill('100')
  await page.getByLabel('Текущая стоимость').fill('120')
  await page.getByLabel('Выплаты').fill('3')
  await page.getByLabel('Комиссии').fill('1')
  await page.getByLabel('Включать в баланс').check()
  await tap('Сохранить')
  await expect(page.getByRole('article')).toContainText(/22\s*%/)
  await tap('Обновить оценку')
  await page.getByLabel('Текущая стоимость').fill('150')
  await tap('Сохранить')
  await expect(page.getByText('История · 2')).toBeVisible()
  await go('Обзор')
  await expect(page.getByText(/245,00/).first()).toBeVisible()
  await go('Выписка CSV')
  const data = [
    'Дата операции;Статус;Сумма платежа;Валюта платежа;Категория;Описание',
    '03.04.2025 09:00;OK;-12,34;RUB;Учёба;Книга',
    '03.04.2025 09:00;OK;-12,34;RUB;Учёба;Книга',
    '03.04.2025 10:00;OK;-200;RUB;Переводы;Перевод',
    '03.04.2025 11:00;FAILED;-400;RUB;Такси;Поездка',
    '03.04.2025 12:00;OK;10;RUB;Неизвестно;Тетрадь',
  ].join('\n')
  await page
    .getByLabel('Выбрать CSV')
    .setInputFiles({ name: 'test.csv', mimeType: 'text/csv', buffer: Buffer.from(data) })
  await tap('Проверить строки')
  await expect(page.getByText('Возможный дубль')).toBeVisible()
  await expect(page.getByText('На проверку')).toHaveCount(2)
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1)
  await button(page, 'Редактировать').last().tap()
  await page.getByRole('combobox', { name: 'Тип', exact: true }).last().selectOption('expense')
  await page
    .getByRole('combobox', { name: 'Категория', exact: true })
    .last()
    .selectOption({ label: '🎓 Учёба' })
  await tap('Проверить правку')
  await expect(page.getByText('Неизвестно → Учёба')).toBeVisible()
  await tap('Импортировать выбранные (2)')
  await expect(page.getByText('Импортировано операций: 2')).toBeVisible()
  await go('Счета')
  await expect(page.getByRole('article')).toContainText('72,66')
})
