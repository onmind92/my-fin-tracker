import { expect, test, type Route } from '@playwright/test'
import { button } from './helpers'

test('review compares the synthetic detectors and persists reversible verdicts', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.com')
  await page.getByLabel('Пароль').fill('synthetic-demo-only')
  await button(page, 'Войти').click()
  await button(page, 'Отклонения').click()
  await button(page, 'Демо').click()
  await expect(button(page, 'К проверке · 10')).toBeVisible()
  const detail = page.locator('#review-detail')
  await expect(detail).toContainText('В пределах порога')
  await expect(detail).toContainText('Выше порога')
  await expect(detail).toContainText('0,1853')
  if (test.info().config.metadata.captureReview) {
    await page.mouse.move(1, 1)
    await page.screenshot({ path: '../docs/review.png', animations: 'disabled' })
  }
  await page.getByText('Метка генератора').click()
  await expect(detail).toContainText('Покупка ночью')
  await button(page, 'Ожидаемый').click()
  await expect(button(page, 'Ожидаемые · 1')).toBeVisible()
  await page.reload()
  await button(page, 'Отклонения').click()
  await button(page, 'Демо').click()
  await button(page, 'Ожидаемые · 1').click()
  await expect(detail).toContainText('Отмечено как ожидаемый расход')
  await button(page, 'Вернуть к проверке').click()
  await button(page, 'К проверке · 10').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('region', { name: 'Список сигналов' }).getByRole('button').nth(1).click()
  await expect(detail).toContainText('Здоровье')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await button(page, 'Необычный').click()
  await button(page, 'Необычные · 1').click()
  await button(page, 'Вернуть к проверке').click()
  await expect(button(page, 'К проверке · 10')).toBeVisible()
  await button(page, 'Мои расходы').click()
  await expect(page.getByText('Проверка по Z-score')).toBeVisible()
})

test('the demo reconciles six closed months and ignores an older range response', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.com')
  await page.getByLabel('Пароль').fill('synthetic-demo-only')
  const dashboard = page.waitForResponse((r) => r.url().endsWith('/api/v1/dashboard') && r.ok())
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  const data = await (await dashboard).json()
  expect(data.net_worth_minor).toBe(9300000)
  expect(data.month.cash_flow_minor).toBe(300000)
  expect(data.forecast.average_monthly_growth_minor).toBe(1250000)
  expect(data.forecast.six_months_minor).toBe(16800000)
  expect(data.active_goals[0].progress_percent).toBe(60)
  expect(data.budget_preview[0].usage_percent).toBe(20)
  await expect(page.getByText('Study fund')).toBeVisible()
  await expect(page.getByText('Общий капитал', { exact: true }).locator('..').locator('..')).toContainText(
    /93\s000,00/,
  )
  await expect(page.locator('output[aria-label="Общий капитал"]')).toContainText(/93\s000,00/)
  await expect(page.locator('.recharts-surface').first()).toBeVisible()

  if (test.info().config.metadata.captureDemo) {
    await page.setViewportSize({ width: 1440, height: 1190 })
    await page.mouse.move(1, 1)
    // Wait for Recharts' JavaScript animation only when producing the README image.
    await page.waitForTimeout(2000)
    await page.screenshot({ path: '../docs/demo.png', animations: 'disabled' })
  }

  const slow = Promise.withResolvers<Route>()
  await page.route('**/api/v1/dashboard', (route) => slow.resolve(route), { times: 1 })
  await page.getByRole('button', { name: '1M', exact: true }).click()
  const older = await slow.promise
  await page.route(
    '**/api/v1/dashboard',
    async (route) => {
      await route.fulfill({ json: { ...data, net_worth_minor: 9400000 } })
    },
    { times: 1 },
  )
  await page.getByRole('button', { name: '3M', exact: true }).click()
  await expect(page.getByText(/94\s000,00/)).toBeVisible()
  const delivered = page.waitForResponse((r) => r.url().endsWith('/api/v1/dashboard'))
  await older.fulfill({ json: data })
  await (await delivered).finished()
  await page.getByRole('button', { name: 'Счета', exact: true }).click()
  await expect(page.getByText('Everyday')).toBeVisible()
  await page.getByRole('button', { name: 'Обзор', exact: true }).click()
  await expect(page.getByText(/94\s000,00/)).toBeVisible()
  await button(page, 'Капитал').click()
  await expect(page.getByText('1,9 мес')).toBeVisible()
  await expect(page.getByText('Лучший месяц').locator('..')).toContainText(/14\s000,00/)
  await expect(page.getByText('Изменение за период').locator('..')).toContainText(/3\s000,00/)
  await button(page, '3 месяца').click()
  await expect(page.getByText('Изменение за период').locator('..')).toContainText(/24\s000,00/)
  if (process.env.CAPTURE_CAPITAL_DESKTOP) {
    await page.setViewportSize({ width: 1440, height: 1140 })
    await page.screenshot({ path: process.env.CAPTURE_CAPITAL_DESKTOP, fullPage: true })
  }
  await button(page, 'EN').click()
  await expect(page.getByRole('heading', { name: 'Cash reserve' })).toBeVisible()
  await expect(page.getByText('1.9 mo')).toBeVisible()
})

test('English UI persists through login and reload without changing the ledger', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', (route) => route.abort())
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/login')
  await button(page, 'EN').click()
  await page.getByLabel('Email').fill('demo@example.com')
  await page.getByLabel('Password').fill('synthetic-demo-only')
  await button(page, 'Sign in').click()
  await button(page, 'Alerts').click()
  await button(page, 'Demo').click()
  await expect(page.locator('#review-detail')).toContainText('0.1853')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(button(page, 'Overview')).toBeVisible()
  await button(page, 'RU').click()
  await expect(button(page, 'Обзор')).toBeVisible()
})
