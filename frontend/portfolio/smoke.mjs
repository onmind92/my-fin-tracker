import { chromium, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { extname } from 'node:path'

const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.pdf': 'application/pdf' }
const server = createServer(async (req, res) => {
  const path = req.url === '/' ? '/index.html' : req.url
  if (!/^\/(index\.html|study\.pdf|assets\/[\w-]+\.(css|js))$/.test(path)) {
    res.writeHead(404).end()
    return
  }
  try {
    const body = await readFile('dist-portfolio' + path)
    res.writeHead(200, { 'Content-Type': mime[extname(path)] }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined })
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({ viewport: { width: 1360, height: 940 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', (r) => {
    if (!r.url().startsWith(url + '/') || ['fetch', 'xhr'].includes(r.resourceType())) errors.push(r.url())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.clock.install()
  await page.goto(url)
  await expect(button('To review · 10')).toBeVisible()
  await expect(page.locator('#review-detail')).toContainText('0.1853')
  if (process.env.CAPTURE_PORTFOLIO) await page.screenshot({ path: '../research/output/demo.png' })
  const pdf = await page.request.get(
    await page.getByRole('link', { name: 'Study PDF' }).evaluate((a) => a.href),
  )
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-')
  await page.getByText('Generator label').click()
  await expect(page.locator('#review-detail')).toContainText('Night purchase')
  await button('Expected').click()
  await button('Expected · 1').click()
  await button('RU').click()
  await expect(button('Ожидаемые · 1')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await fits()
  await button('EN').click()
  await fits()
  await button('Overview').click()
  await expect(page.locator('.recharts-surface').first()).toBeVisible()
  await page.getByRole('slider').press('End')
  await expect(page.getByText(/100%/)).toBeVisible()
  await fits()
  await button('Expense review').click()
  await button('Expected · 1').click()
  await button('Return to review').click()
  await button('To review · 10').click()
  await button('Expected').click()
  await expect(button('Expected · 1')).toBeVisible()
  await page.clock.fastForward(901000)
  await expect(button('To review · 10')).toBeVisible()
  await button('Overview').click()
  await expect(page.getByRole('slider')).toHaveValue('30000')
  await button('Reset demo').click()
  await button('Expected').click()
  await page.reload()
  await expect(button('To review · 10')).toBeVisible()
  expect(errors).toEqual([])
  console.log('Portfolio passed desktop, mobile, language, review, reset and network checks.')
} finally {
  server.close()
  await browser.close()
}
