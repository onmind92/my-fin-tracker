import { expect, test, type Route } from '@playwright/test'

test('the demo reconciles six closed months and ignores an older range response', async ({ page }) => {
  await page.route('https://fonts.googleapis.com/**', route => route.abort())
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@example.com')
  await page.getByLabel('Пароль').fill('synthetic-demo-only')
  const dashboard = page.waitForResponse(r => r.url().endsWith('/api/v1/dashboard') && r.ok())
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  const data = await (await dashboard).json()
  expect(data.net_worth_minor).toBe(9300000)
  expect(data.month.cash_flow_minor).toBe(300000)
  expect(data.forecast.average_monthly_growth_minor).toBe(1250000)
  expect(data.forecast.six_months_minor).toBe(16800000)
  expect(data.active_goals[0].progress_percent).toBe(60)
  expect(data.budget_preview[0].usage_percent).toBe(20)
  await expect(page.getByText('Study fund')).toBeVisible()
  await expect(page.getByText(/93\s000,00/)).toBeVisible()
  await expect(page.locator('.recharts-surface').first()).toBeVisible()

  if (test.info().config.metadata.captureDemo) {
    await page.setViewportSize({ width: 1440, height: 1190 })
    await page.mouse.move(1, 1)
    // Wait for Recharts' JavaScript animation only when producing the README image.
    await page.waitForTimeout(2000)
    await page.screenshot({ path: '../docs/demo.png', animations: 'disabled' })
  }

  const slow = Promise.withResolvers<Route>()
  await page.route('**/api/v1/dashboard', route => slow.resolve(route), { times: 1 })
  await page.getByRole('button', { name: '1M', exact: true }).click()
  const older = await slow.promise
  await page.route('**/api/v1/dashboard', async route => {
    await route.fulfill({ json: { ...data, net_worth_minor: 9400000 } })
  }, { times: 1 })
  await page.getByRole('button', { name: '3M', exact: true }).click()
  await expect(page.getByText(/94\s000,00/)).toBeVisible()
  const delivered = page.waitForResponse(r => r.url().endsWith('/api/v1/dashboard'))
  await older.fulfill({ json: data })
  await (await delivered).finished()
  await page.getByRole('button', { name: 'Счета', exact: true }).click()
  await expect(page.getByText('Everyday')).toBeVisible()
  await page.getByRole('button', { name: 'Обзор', exact: true }).click()
  await expect(page.getByText(/94\s000,00/)).toBeVisible()
})
