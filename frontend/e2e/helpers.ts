import { expect, type Page } from '@playwright/test'

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

export async function register(page: Page, email: string) {
  await button(page, 'Создать').click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Пароль').fill('synthetic password only')
  await button(page, 'Создать аккаунт').click()
}

export async function addAccount(page: Page, name: string, balance: string) {
  await button(page, 'Новый счёт').click()
  await page.getByLabel('Название').fill(name)
  await page.getByLabel('Начальный баланс').fill(balance)
  await page.locator('form').getByRole('button', { name: 'Создать счёт' }).click()
  await expect(page.getByText(name, { exact: true })).toBeVisible()
}
