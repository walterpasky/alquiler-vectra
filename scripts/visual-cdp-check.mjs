import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.VISUAL_BASE || 'http://127.0.0.1:4173'
const CDP = process.env.VISUAL_CDP || 'http://127.0.0.1:9224'
const OUT = path.resolve('screenshots')
fs.mkdirSync(OUT, { recursive: true })

const logs = []
function attach(page, tag) {
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${tag}][console.${msg.type()}] ${msg.text()}`)
  })
  page.on('pageerror', (err) => logs.push(`[${tag}][pageerror] ${err.message}`))
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: true })
  console.log('shot', name)
}

const browser = await chromium.connectOverCDP(CDP)
console.log('connected over CDP')

async function makeContext(opts) {
  try {
    return await browser.newContext(opts)
  } catch (err) {
    console.log('newContext fallback:', String(err).split('\n')[0])
    return browser.contexts()[0]
  }
}

try {
  // ---------- Desktop (owner) ----------
  const ctx = await makeContext({
    viewport: { width: 1440, height: 1000 },
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
  })
  const page = await ctx.newPage()
  attach(page, 'desktop')
  await page.setViewportSize({ width: 1440, height: 1000 })

  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  console.log('TITLE:', await page.title())
  await page.waitForSelector('text=Ingresá a tu cuenta', { timeout: 15000 })
  await shot(page, '01-login-desktop.png')

  await page.getByRole('button', { name: 'Entrar como dueño' }).click()
  await page.waitForSelector('text=Hola, Walter.', { timeout: 15000 })
  await page.waitForTimeout(600)
  console.log('OVERVIEW HEADINGS:', (await page.locator('h1,h2,h3').allTextContents()).slice(0, 14).join(' | '))
  console.log('OVERFLOW DESKTOP:', await page.evaluate(() => `${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`))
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

  // modal check from overview
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Registrar pago' }).first().click()
  await page.waitForSelector('text=Se imputa al saldo pendiente más antiguo', { timeout: 10000 })
  await page.waitForTimeout(300)
  await shot(page, '09-payment-modal-desktop.png')
  await page.keyboard.press('Escape')

  // ---------- Mobile (same context to keep session) ----------
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Hola, Walter.', { timeout: 10000 })
  await page.waitForTimeout(500)
  await shot(page, '12-overview-mobile.png')
  console.log('OVERFLOW MOBILE OVERVIEW:', await page.evaluate(() => `${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`))

  await page.goto(BASE + '/#/semanas', { waitUntil: 'networkidle' })
  await page.waitForSelector('.week-card', { timeout: 10000 })
  await shot(page, '13-weeks-mobile.png')
  console.log('OVERFLOW MOBILE WEEKS:', await page.evaluate(() => `${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`))

  await page.goto(BASE + '/#/semanas/5', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  await shot(page, '14-week5-mobile.png')
  console.log('OVERFLOW MOBILE WEEK:', await page.evaluate(() => `${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`))

  await page.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Tarifas y valores', { timeout: 10000 })
  await shot(page, '15-rates-mobile.png')
  console.log('OVERFLOW MOBILE RATES:', await page.evaluate(() => `${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`))

  await page.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Nuevo pago', { timeout: 10000 })
  await shot(page, '16-payments-mobile.png')

  await page.goto(BASE + '/#/cuenta', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Cambiar contraseña', { timeout: 10000 })
  await shot(page, '17-account-mobile.png')

  // login page mobile (sign out first via UI)
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click()
  await page.waitForSelector('text=Ingresá a tu cuenta', { timeout: 10000 })
  await page.waitForTimeout(300)
  await shot(page, '11-login-mobile.png')

  // ---------- Driver (mobile) ----------
  await page.getByRole('button', { name: 'Entrar como conductor' }).click()
  await page.waitForSelector('text=Hola, Jonathan.', { timeout: 15000 })
  await page.waitForTimeout(500)
  await shot(page, '18-driver-overview-mobile.png')
  await page.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  console.log('DRIVER at /tarifas URL:', page.url(), '| title:', await page.locator('h1').first().textContent())
  await page.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await page.locator('h1').filter({ hasText: 'Pagos' }).waitFor({ timeout: 10000 })
  console.log('DRIVER sees Nuevo pago?', (await page.getByRole('button', { name: 'Nuevo pago' }).count()) > 0)
  await shot(page, '19-driver-payments-mobile.png')
  await page.goto(BASE + '/#/semanas/6', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  console.log('DRIVER sees Editar conceptos?', (await page.getByText('Editar conceptos de la semana').count()) > 0)
  console.log('DRIVER sees Registrar pago?', (await page.getByRole('button', { name: 'Registrar pago' }).count()) > 0)
  await shot(page, '20-driver-week6-mobile.png')

  await ctx.close()
} catch (err) {
  console.error('VISUAL CHECK ERROR:', err)
  process.exitCode = 1
} finally {
  await browser.close().catch(() => {})
  console.log('\n--- console logs ---')
  if (logs.length === 0) console.log('(sin errores ni warnings de consola)')
  else logs.slice(0, 60).forEach((l) => console.log(l))
}
