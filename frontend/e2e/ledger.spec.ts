import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function register(page: Page, email: string) {
  await button(page, 'Создать').click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Пароль').fill('synthetic password only')
  await button(page, 'Создать аккаунт').click()
}

async function addAccount(page: Page, name: string, balance: string) {
  await button(page, 'Новый счёт').click()
  await page.getByLabel('Название').fill(name)
  await page.getByLabel('Начальный баланс').fill(balance)
  await page.locator('form').getByRole('button', { name: 'Создать счёт' }).click()
  await expect(page.getByText(name, { exact: true })).toBeVisible()
}

test('a synthetic ledger survives navigation and stays separate after logout', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', route => route.abort())
  await page.goto('/')
  await register(page, 'ledger@example.com')
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
  await button(page, 'Счета').click()
  await addAccount(page, 'Daily', '100')
  await addAccount(page, 'Savings', '0')

  await button(page, 'Операции').click()
  await button(page, 'Добавить операцию').click()
  await page.getByPlaceholder('0,00').fill('10')
  await button(page, 'Дополнительно').click()
  await page.getByRole('combobox', { name: 'Счёт', exact: true }).selectOption({ label: 'Daily' })
  await page.getByLabel('Комментарий').fill('Synthetic lunch')
  await button(page, 'Добавить').click()
  await expect(page.getByText('Synthetic lunch')).toBeVisible()

  await button(page, 'Перевод между счетами').click()
  await page.getByLabel('Сумма, ₽').fill('25')
  await page.getByLabel('Со счёта').selectOption({ label: 'Daily' })
  await page.getByLabel('На счёт').selectOption({ label: 'Savings' })
  await button(page, 'Перевести').click()
  await expect(page.getByText('Daily → Savings')).toBeVisible()
  await button(page, 'Счета').click()
  await expect(page.getByRole('article').filter({ hasText: 'Daily' })).toContainText('65,00')
  await expect(page.getByRole('article').filter({ hasText: 'Savings' })).toContainText('25,00')

  await button(page, 'Цели').click()
  await button(page, 'Новая цель').click()
  await page.getByLabel('Название').fill('Reserve')
  await page.getByLabel('Тип цели').selectOption('current')
  await page.getByLabel('Целевая сумма').fill('100')
  await button(page, 'По счёту').click()
  await page.getByLabel('Связанный счёт').selectOption({ label: 'Savings' })
  await button(page, 'Сохранить цель').click()
  const goal = page.getByRole('article').filter({ hasText: 'Reserve' })
  await expect(goal).toContainText('25,00')
  await expect(goal).toContainText('25%')

  await button(page, 'Ещё').click()
  await button(page, 'Выйти').click()
  const loaded = page.waitForResponse(r => r.url().endsWith('/api/v1/dashboard') && r.ok())
  await register(page, 'empty@example.com')
  await loaded
  await button(page, 'Обзор').click()
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
  await expect(page.getByText('Synthetic lunch')).toHaveCount(0)
  await expect(page.getByText('Reserve')).toHaveCount(0)
})
