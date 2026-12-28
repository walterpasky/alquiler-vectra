#!/usr/bin/env node
/**
 * Verificación de navegador contra Supabase REAL (sin modo demo).
 * - Login del dueño y del conductor (usuario + contraseña).
 * - Alta de un pago de semana 6 desde el dueño → semana 6 pagada.
 * - El conductor, en OTRO contexto/navegador, lo ve actualizarse en vivo (Realtime).
 * - Baja del pago → semana 6 vuelve a pendiente y el conductor lo ve en vivo.
 * Deja la base como estaba (5 pagos iniciales).
 *
 * Requiere: E2E_CDP (Chrome headless con --remote-debugging-port) y ../_secrets/credenciales-app.json
 */
import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.VISUAL_BASE || 'http://127.0.0.1:4173'
const CDP = process.env.E2E_CDP || 'http://127.0.0.1:9232'
const here = path.dirname(fileURLToPath(import.meta.url))
const creds = JSON.parse(fs.readFileSync(path.resolve(here, '..', '..', '_secrets', 'credenciales-app.json'), 'utf8'))
const owner = creds.usuarios.find((u) => u.username === 'walter')
const driver = creds.usuarios.find((u) => u.username === 'jonathan')

const logs = []
let stepNo = 0
function step(name) {
  stepNo++
  console.log(`\n[${stepNo}] ${name}`)
}
function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg)
  console.log('  ok -', msg)
}
const compact = (s) => (s || '').replace(/\s+/g, '')

async function login(page, user, password, expectedGreeting) {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForSelector('#login-user', { timeout: 20000 })
  await page.fill('#login-user', user)
  await page.fill('#login-password', password)
  await page.getByRole('button', { name: 'Ingresar', exact: false }).click()
  await page.waitForSelector(`text=${expectedGreeting}`, { timeout: 25000 })
  await page.waitForTimeout(800)
}

const browser = await chromium.connectOverCDP(CDP)
let ctxOwner, ctxDriver
try {
  step('Login real del dueño en el build de producción')
  ctxOwner = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' })
  const page = await ctxOwner.newPage()
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[owner.${m.type()}] ${m.text()}`) })
  page.on('pageerror', (e) => logs.push(`[owner.pageerror] ${e.message}`))
  await login(page, 'walter', owner.password, 'Hola, Walter.')
  assert((await page.getByText('Modo demostración').count()) === 0, 'no está en modo demo (usa Supabase real)')
  assert((await page.locator('.hero-due-week').innerText()).trim() === 'Semana 6', 'hero: Semana 6')
  assert(compact(await page.locator('.hero-due-amount').innerText()) === '$407.400', 'hero: $407.400')
  await page.screenshot({ path: 'screenshots/real-01-owner-overview.png', fullPage: true })

  step('Login real del conductor en otro contexto (otro navegador equivalente)')
  ctxDriver = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' })
  const dp = await ctxDriver.newPage()
  dp.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[driver.${m.type()}] ${m.text()}`) })
  dp.on('pageerror', (e) => logs.push(`[driver.pageerror] ${e.message}`))
  await login(dp, 'jonathan', driver.password, 'Hola, Jonathan.')
  await dp.goto(BASE + '/#/semanas/6', { waitUntil: 'networkidle' })
  await dp.waitForSelector('text=Desglose de la semana', { timeout: 15000 })
  assert((await dp.locator('.state-card-title').innerText()).includes('Todavía no vence'), 'conductor ve Semana 6 pendiente antes del pago')

  step('Dueño registra pago real de semana 6 por $407.400')
  await page.locator('.page-actions').getByRole('button', { name: 'Registrar pago' }).click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 15000 })
  await dialog.getByRole('button', { name: 'Registrar pago' }).click()
  await dialog.waitFor({ state: 'detached', timeout: 20000 })
  await page.waitForFunction(() => document.querySelector('.hero-due-week')?.textContent?.includes('Semana 7'), null, { timeout: 20000 })
  await page.waitForTimeout(500)
  assert((await page.locator('.hero-aside').innerText()).includes('Semana 7'), 'dueño: próximo vencimiento Semana 7 (falta UF)')

  step('Realtime: el conductor ve la semana 6 pagada SIN recargar')
  await dp.waitForFunction(
    () => document.querySelector('.state-card-title')?.textContent?.includes('Pagada en fecha'),
    null,
    { timeout: 25000 },
  )
  assert(true, 'Realtime propagó el pago al otro contexto')
  await dp.screenshot({ path: 'screenshots/real-02-driver-week6-paid-realtime.png', fullPage: true })

  step('Dueño elimina el pago de prueba y se restaura el estado')
  await page.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await page.waitForSelector('.payment-row', { timeout: 15000 })
  const before = await page.locator('.payment-row').count()
  assert(before === 6, `hay 6 pagos tras el agregado (${before})`)
  const first = page.locator('.payment-row').first()
  assert(compact(await first.innerText()).includes('$407.400'), 'primer pago es el de prueba $407.400')
  await first.locator('button[title="Eliminar pago"]').click()
  const confirm = page.locator('[role="dialog"]')
  await confirm.waitFor()
  await confirm.getByRole('button', { name: 'Eliminar pago' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.payment-row').length === 5, null, { timeout: 20000 })
  await page.waitForTimeout(300)
  assert(compact(await page.locator('.payment-row').first().innerText()).includes('$419.082'), 'quedan los 5 pagos originales')

  step('Realtime: el conductor ve que la semana 6 volvió a pendiente')
  await dp.waitForFunction(
    () => document.querySelector('.state-card-title')?.textContent?.includes('Todavía no vence'),
    null,
    { timeout: 25000 },
  )
  assert(true, 'Realtime propagó la eliminación')

  step('Conductor sigue sin permisos de escritura en la UI real')
  assert((await dp.getByRole('button', { name: 'Registrar pago' }).count()) === 0, 'sin botón Registrar pago')
  assert((await dp.getByText('Editar conceptos de la semana').count()) === 0, 'sin formulario de edición')
  await dp.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await dp.waitForSelector('text=Hola, Jonathan.', { timeout: 15000 })
  assert(dp.url().endsWith('#/'), 'ruta /tarifas redirige al inicio del conductor')

  console.log('\nREAL SUPABASE CHECK OK')
} catch (err) {
  console.error('\nREAL SUPABASE CHECK ERROR:', err)
  process.exitCode = 1
} finally {
  await ctxOwner?.close().catch(() => {})
  await ctxDriver?.close().catch(() => {})
  await browser.close().catch(() => {})
  console.log('\n--- console logs ---')
  if (logs.length === 0) console.log('(sin errores ni warnings de consola)')
  else logs.slice(0, 80).forEach((l) => console.log(l))
}
