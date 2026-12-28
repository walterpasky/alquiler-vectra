import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.VISUAL_BASE || 'http://127.0.0.1:4173'
const OUT = path.resolve('screenshots')
fs.mkdirSync(OUT, { recursive: true })

const logs = []
function attach(page, tag) {
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${tag}][console.${msg.type()}] ${msg.text()}`)
  })
  page.on('pageerror', (err) => logs.push(`[${tag}][pageerror] ${err.message}`))
}

async function shot(page, name, fullPage = true) {
  await page.screenshot({ path: path.join(OUT, name), fullPage })
  console.log('shot', name)
}

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-color-profile=srgb'],
})

try {
  // ---------- Desktop ----------
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
  })
  const page = await ctx.newPage()
  attach(page, 'desktop')

  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  console.log('TITLE:', await page.title())
  await page.waitForSelector('text=Ingresá a tu cuenta', { timeout: 15000 })
  await shot(page, '01-login-desktop.png')

  await page.getByRole('button', { name: 'Entrar como dueño' }).click()
  await page.waitForSelector('text=Hola, Walter.', { timeout: 15000 })
  await page.waitForTimeout(600)
  console.log('OVERVIEW HEADINGS:', (await page.locator('h1,h2,h3').allTextContents()).slice(0, 12).join(' | '))
  await shot(page, '02-overview-desktop.png')

  await page.getByRole('link', { name: 'Semanas', exact: true }).first().click()
  await page.waitForSelector('text=Semana 1', { timeout: 10000 })
  await page.waitForTimeout(300)
  await shot(page, '03-weeks-desktop.png')

  await page.locator('a.week-row-link', { hasText: 'Semana 6' }).first().click()
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  await page.waitForTimeout(300)
  await shot(page, '04-week6-desktop.png')

  await page.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Tarifas y valores', { timeout: 10000 })
  await shot(page, '05-rates-desktop.png')

  await page.goto(BASE + '/#/analisis', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Análisis de cobranzas', { timeout: 10000 })
  await shot(page, '06-analytics-desktop.png')

  await page.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Nuevo pago', { timeout: 10000 })
  await shot(page, '07-payments-desktop.png')

  await page.goto(BASE + '/#/cuenta', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Cambiar contraseña', { timeout: 10000 })
  await shot(page, '08-account-desktop.png')

  await ctx.close()

  // ---------- Mobile ----------
  const mctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
  })
  const m = await mctx.newPage()
  attach(m, 'mobile')

  await m.goto(BASE + '/', { waitUntil: 'networkidle' })
  await m.waitForSelector('text=Ingresá a tu cuenta', { timeout: 15000 })
  await shot(m, '11-login-mobile.png')

  await m.getByRole('button', { name: 'Entrar como dueño' }).click()
  await m.waitForSelector('text=Hola, Walter.', { timeout: 15000 })
  await m.waitForTimeout(600)
  await shot(m, '12-overview-mobile.png')
  const overflow = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  console.log('MOBILE OVERFLOW OVERVIEW:', JSON.stringify(overflow))

  await m.goto(BASE + '/#/semanas', { waitUntil: 'networkidle' })
  await m.waitForSelector('text=Semana 1', { timeout: 10000 })
  await shot(m, '13-weeks-mobile.png')

  await m.goto(BASE + '/#/semanas/5', { waitUntil: 'networkidle' })
  await m.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  await shot(m, '14-week5-mobile.png')

  await m.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await m.waitForSelector('text=Tarifas y valores', { timeout: 10000 })
  await shot(m, '15-rates-mobile.png')

  await m.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await m.waitForSelector('text=Nuevo pago', { timeout: 10000 })
  await shot(m, '16-payments-mobile.png')

  await m.goto(BASE + '/#/cuenta', { waitUntil: 'networkidle' })
  await m.waitForSelector('text=Cambiar contraseña', { timeout: 10000 })
  await shot(m, '17-account-mobile.png')

  // conductor demo (fresh context, same mobile viewport)
  const dctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
  })
  const d = await dctx.newPage()
  attach(d, 'driver')
  await d.goto(BASE + '/', { waitUntil: 'networkidle' })
  await d.waitForSelector('text=Ingresá a tu cuenta', { timeout: 15000 })
  await d.getByRole('button', { name: 'Entrar como conductor' }).click()
  await d.waitForSelector('text=Hola, Jonathan.', { timeout: 15000 })
  await d.waitForTimeout(500)
  await shot(d, '18-driver-overview-mobile.png')
  await d.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await d.waitForTimeout(600)
  console.log('DRIVER at /tarifas URL:', d.url())
  await dctx.close()

  await mctx.close()
} catch (err) {
  console.error('VISUAL CHECK ERROR:', err)
  process.exitCode = 1
} finally {
  await browser.close()
  console.log('\n--- console logs ---')
  if (logs.length === 0) console.log('(sin errores ni warnings de consola)')
  else logs.slice(0, 60).forEach((l) => console.log(l))
}
