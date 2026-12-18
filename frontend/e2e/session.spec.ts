import { expect, test, type Page, type Route } from '@playwright/test'
import { addAccount, button, register } from './helpers'

async function openLedger(page: Page, name: string) {
  await page.route('https://fonts.googleapis.com/**', route => route.abort())
  await page.goto('/')
  await register(page, name + '@example.com')
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
  await button(page, 'Счета').click()
  await addAccount(page, 'First user only', '150')
}

async function pauseNextDashboard(page: Page) {
  const { promise, resolve } = Promise.withResolvers<Route>()
  await page.route('**/api/v1/dashboard', route => resolve(route), { times: 1 })
  return { pending: promise }
}

test('slow and failed initial loads never reuse the previous ledger', async ({ page }) => {
  await openLedger(page, 'slow-owner')
  await button(page, 'Ещё').click()
  await button(page, 'Выйти').click()
  const { pending } = await pauseNextDashboard(page)
  await register(page, 'slow-new@example.com')
  const request = await pending
  await button(page, 'Счета').click()
  const old = page.getByText('First user only', { exact: true })
  expect(await old.count()).toBe(0)
  await request.fulfill({ status: 503, json: { error: 'Synthetic outage' } })
  await expect(page.getByText('Synthetic outage')).toBeVisible()
  expect(await old.count()).toBe(0)
  await button(page, 'Повторить').click()
  await button(page, 'Обзор').click()
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
})

test('session expiry discards the open form and its draft', async ({ page }) => {
  await openLedger(page, 'expired-owner')
  await button(page, 'Новый счёт').click()
  await page.getByLabel('Название').fill('Private draft')
  await page.route('**/api/v1/accounts', route => route.fulfill({ status: 401 }), { times: 1 })
  await page.locator('form').getByRole('button', { name: 'Создать счёт' }).click()
  await register(page, 'expired-new@example.com')
  await expect(page.getByRole('navigation')).toBeVisible()
  expect(await page.getByPlaceholder('Основная карта').count()).toBe(0)
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
})

test('a late response from an old session cannot sign out a new user', async ({ page }) => {
  await openLedger(page, 'late-owner')
  await button(page, 'Обзор').click()
  const { pending } = await pauseNextDashboard(page)
  await button(page, '1M').click()
  const old = await pending
  await button(page, 'Ещё').click()
  await button(page, 'Выйти').click()
  await register(page, 'late-new@example.com')
  await button(page, 'Обзор').click()
  await expect(page.getByText('Создайте первый счёт')).toBeVisible()
  await old.fulfill({ status: 401 })
  await button(page, 'Ещё').click()
  await expect(page.getByLabel('Email')).toHaveValue('late-new@example.com')
})

test('a restored session can download and preview its own synthetic archive', async ({ page }) => {
  await openLedger(page, 'reloaded-owner')
  await page.reload()
  await expect(page.getByRole('region', {name:'Счета'}).getByText('First user only', { exact: true })).toBeVisible()
  await button(page, 'Ещё').click()
  const pending = page.waitForEvent('download')
  await button(page, 'Резервная копия JSON').click()
  const archive = await pending
  expect(archive.suggestedFilename()).toBe('finance-backup.json')
  await button(page, 'Импорт и восстановление').click()
  await page.getByLabel('Выбрать копию JSON').setInputFiles(await archive.path())
  await expect(button(page, 'Подтвердить объединение')).toBeEnabled()
})

test('two tabs can both write and logout clears both workspaces', async ({ page, context }) => {
  await openLedger(page, 'shared-tabs')
  const other = await context.newPage()
  await other.route('https://fonts.googleapis.com/**', route => route.abort())
  await other.goto('/')
  await expect(other.getByRole('region', {name:'Счета'}).getByText('First user only', { exact: true })).toBeVisible()
  await addAccount(page, 'From first tab', '5')
  await button(other, 'Счета').click()
  await addAccount(other, 'From second tab', '7')
  await expect(other.getByText('From first tab', { exact: true })).toBeVisible()
  await button(page, 'Новый счёт').click()
  await page.getByLabel('Название').fill('Private draft')
  await button(other, 'Ещё').click()
  await button(other, 'Выйти').click()
  for (const tab of [page, other]) {
    await expect(tab.getByLabel('Пароль')).toBeVisible()
    await expect(tab.getByText('First user only')).toHaveCount(0)
    await expect(tab.getByPlaceholder('Основная карта')).toHaveCount(0)
  }
})
