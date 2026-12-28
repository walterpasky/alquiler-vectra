import { chromium } from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs'

const BASE = process.env.VISUAL_BASE || 'http://127.0.0.1:4173'
const CDP = process.env.E2E_CDP || 'http://127.0.0.1:9227'
const OUT = path.resolve('screenshots')
fs.mkdirSync(OUT, { recursive: true })

const logs = []
let stepNo = 0
function step(name) {
  stepNo++
  console.log(`\n[${stepNo}] ${name}`)
}
function assert(cond, message) {
  if (!cond) throw new Error('ASSERT FAILED: ' + message)
  console.log('  ok -', message)
}
const norm = (s) => (s || '').replace(/\s+/g, ' ').trim()
const compact = (s) => (s || '').replace(/\s+/g, '')

const browser = await chromium.connectOverCDP(CDP)
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  locale: 'es-AR',
  timezoneId: 'America/Argentina/Buenos_Aires',
})
const page = await ctx.newPage()
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${msg.type()}] ${msg.text()}`)
})
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`))

try {
  step('Login dueño (demo)')
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Ingresá a tu cuenta', { timeout: 15000 })
  await page.getByRole('button', { name: 'Entrar como dueño' }).click()
  await page.waitForSelector('text=Hola, Walter.', { timeout: 15000 })
  await page.waitForTimeout(500)

  step('Estado inicial: próxima semana 6, $407.400')
  assert(norm(await page.locator('.hero-due-week').innerText()) === 'Semana 6', 'hero muestra Semana 6')
  assert(compact(await page.locator('.hero-due-amount').innerText()) === '$407.400', 'hero muestra $407.400')

  step('Registrar pago con el monto precargado (semana 6)')
  await page.locator('.page-actions').getByRole('button', { name: 'Registrar pago' }).click()
  const dialog = page.locator('[role="dialog"]')
  await dialog.waitFor({ timeout: 10000 })
  const amountVal = await dialog.locator('#payment-amount').inputValue()
  assert(compact(amountVal) === '407400', `monto precargado = 407400 (era ${amountVal})`)
  const previewText = await dialog.innerText()
  assert(previewText.includes('Semana 6'), 'vista previa menciona Semana 6')
  await dialog.getByRole('button', { name: 'Registrar pago' }).click()
  await dialog.waitFor({ state: 'detached', timeout: 15000 })
  await page.waitForFunction(
    () => document.querySelector('.hero-due-week')?.textContent?.includes('Semana 7'),
    null,
    { timeout: 15000 },
  )
  await page.waitForTimeout(400)
  await page.screenshot({ path: path.join(OUT, 'e2e-01-owner-after-payment.png'), fullPage: true })
  const asideText = await page.locator('.hero-aside').innerText()
  assert(asideText.includes('Semana 7') && asideText.includes('A confirmar'), 'tras pagar, el próximo vencimiento es Semana 7 a confirmar (falta UF)')
  assert(await page.getByText('Pago registrado y aplicado a las semanas pendientes.').count() > 0, 'toast de pago registrado')

  step('Semana 6 quedó pagada en fecha')
  await page.goto(BASE + '/#/semanas/6', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  assert(norm(await page.locator('.state-card-title').innerText()) === 'Pagada en fecha', 'estado de semana 6 = Pagada en fecha')
  assert(compact(await page.locator('.totals-strip').innerText()).includes('$407.400'), 'totales de semana 6 muestran $407.400')
  await page.screenshot({ path: path.join(OUT, 'e2e-02-week6-paid.png'), fullPage: true })

  step('Pagos: aparece el nuevo pago primero y lo elimino')
  await page.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await page.waitForSelector('.payment-row', { timeout: 10000 })
  const before = await page.locator('.payment-row').count()
  assert(before === 6, `hay 6 pagos (había ${before})`)
  const firstRow = page.locator('.payment-row').first()
  assert(compact(await firstRow.innerText()).includes('$407.400'), 'primer pago = $407.400')
  assert((await firstRow.innerText()).includes('27 de diciembre de 2026'), 'primer pago con fecha de hoy')
  await firstRow.locator('button[title="Eliminar pago"]').click()
  const confirm = page.locator('[role="dialog"]')
  await confirm.waitFor()
  await confirm.getByRole('button', { name: 'Eliminar pago' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.payment-row').length === 5, null, { timeout: 15000 })
  await page.waitForTimeout(300)
  assert(compact(await page.locator('.payment-row').first().innerText()).includes('$419.082'), 'tras eliminar, el más nuevo vuelve a ser el de $419.082')

  step('Semana 6 vuelve a pendiente tras eliminar el pago')
  await page.goto(BASE + '/#/semanas/6', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  assert(norm(await page.locator('.state-card-title').innerText()) === 'Todavía no vence', 'semana 6 vuelve a "Todavía no vence"')
  const noDaily = await page.locator('.daily-interest').count()
  assert(noDaily === 0, 'semana futura no muestra "hoy se suman..." por día')

  step('Tarifas: agregar UF de enero–febrero 2027 ($2.500)')
  await page.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Tarifas y valores', { timeout: 10000 })
  await page.locator('.rate-hero-card').first().getByRole('button', { name: 'Agregar UF' }).click()
  const ufDialog = page.locator('[role="dialog"]')
  await ufDialog.waitFor()
  assert((await ufDialog.locator('#uf-date').inputValue()) === '2027-01-01', 'fecha propuesta = 2027-01-01')
  await ufDialog.locator('#uf-value').fill('2500')
  await ufDialog.locator('#uf-note').fill('Prueba E2E')
  assert((await ufDialog.innerText()).includes('275.000'), 'vista previa 110 × 2.500 = 275.000')
  await ufDialog.getByRole('button', { name: 'Agregar UF' }).click()
  await ufDialog.waitFor({ state: 'detached', timeout: 15000 })
  await page.waitForTimeout(300)
  assert(await page.getByText('enero–febrero 2027').count() > 0, 'historial muestra el bimestre enero–febrero 2027')

  step('Semana 7 ahora tiene alquiler de $275.000 y total $425.000')
  await page.goto(BASE + '/#/semanas/7', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  const breakdown = compact(await page.locator('.breakdown').innerText())
  assert(breakdown.includes('$275.000'), 'alquiler semana 7 = $275.000')
  assert(compact(await page.locator('.breakdown-total').innerText()).includes('$425.000'), 'total semana 7 = $425.000')
  await page.screenshot({ path: path.join(OUT, 'e2e-03-week7-with-jan-uf.png'), fullPage: true })

  step('Tarifas: eliminar la UF de prueba')
  await page.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Tarifas y valores', { timeout: 10000 })
  const newRate = page.locator('.rate-item').filter({ hasText: 'enero–febrero 2027' }).first()
  await newRate.locator('button[aria-label^="Eliminar UF"]').click()
  const delUfDialog = page.locator('[role="dialog"]')
  await delUfDialog.waitFor()
  await delUfDialog.getByRole('button', { name: 'Eliminar UF' }).click()
  await delUfDialog.waitFor({ state: 'detached', timeout: 15000 })
  await page.waitForTimeout(300)
  assert((await page.getByText('enero–febrero 2027').count()) === 0, 'la UF de prueba ya no está en el historial')

  step('Semana 7 vuelve a "Falta la UF"')
  await page.goto(BASE + '/#/semanas/7', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  assert((await page.locator('.breakdown').innerText()).includes('Falta cargar la UF'), 'semana 7 muestra falta de UF')

  step('Semana 6: editar peajes a $5.000 y ver total $412.400')
  await page.goto(BASE + '/#/semanas/6', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  const tollsInput = page.locator('#edit-tolls')
  await tollsInput.fill('5000')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForFunction(
    () => document.querySelector('.breakdown-total strong')?.textContent?.replace(/\s+/g, '') === '$412.400',
    null,
    { timeout: 15000 },
  )
  assert(true, 'total actualizado a $412.400')
  await page.screenshot({ path: path.join(OUT, 'e2e-04-week6-tolls.png'), fullPage: true })

  step('Semana 6: restaurar peajes a $0 y ver total $407.400')
  await page.locator('#edit-tolls').fill('0')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.waitForFunction(
    () => document.querySelector('.breakdown-total strong')?.textContent?.replace(/\s+/g, '') === '$407.400',
    null,
    { timeout: 15000 },
  )
  assert(true, 'total restaurado a $407.400')

  step('Cerrar sesión y entrar como conductor')
  await page.locator('.sidebar-logout').click()
  await page.waitForSelector('text=Ingresá a tu cuenta', { timeout: 10000 })
  await page.getByRole('button', { name: 'Entrar como conductor' }).click()
  await page.waitForSelector('text=Hola, Jonathan.', { timeout: 15000 })
  assert((await page.locator('.sidebar').getByRole('link', { name: 'Tarifas' }).count()) === 0, 'sidebar del conductor no muestra Tarifas')
  assert((await page.locator('.sidebar').getByRole('link', { name: 'Análisis' }).count()) === 0, 'sidebar del conductor no muestra Análisis')

  step('Conductor no puede entrar a /tarifas')
  await page.goto(BASE + '/#/tarifas', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Hola, Jonathan.', { timeout: 10000 })
  assert(page.url().endsWith('#/'), `redirigido al inicio (${page.url()})`)

  step('Conductor: semana 6 sin acciones de escritura')
  await page.goto(BASE + '/#/semanas/6', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Desglose de la semana', { timeout: 10000 })
  assert((await page.getByText('Editar conceptos de la semana').count()) === 0, 'no ve formulario de edición')
  assert((await page.getByRole('button', { name: 'Registrar pago' }).count()) === 0, 'no ve botón Registrar pago')
  await page.screenshot({ path: path.join(OUT, 'e2e-05-driver-week6-desktop.png'), fullPage: true })

  step('Conductor: pagos sin acciones y sin botón Nuevo pago')
  await page.goto(BASE + '/#/pagos', { waitUntil: 'networkidle' })
  await page.waitForSelector('.payment-row', { timeout: 10000 })
  assert((await page.getByRole('button', { name: 'Nuevo pago' }).count()) === 0, 'no ve Nuevo pago')
  assert((await page.locator('.payment-actions').count()) === 0, 'no ve editar/eliminar pagos')
  await page.screenshot({ path: path.join(OUT, 'e2e-06-driver-payments-desktop.png'), fullPage: true })

  step('Conductor: inicio sin botón Registrar pago')
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForSelector('text=Hola, Jonathan.', { timeout: 10000 })
  assert((await page.getByRole('button', { name: 'Registrar pago' }).count()) === 0, 'inicio del conductor sin Registrar pago')
  await page.screenshot({ path: path.join(OUT, 'e2e-07-driver-overview-desktop.png'), fullPage: true })

  console.log('\nE2E OK')
} catch (err) {
  console.error('\nE2E ERROR:', err)
  try {
    await page.screenshot({ path: path.join(OUT, 'e2e-error.png'), fullPage: true })
  } catch {}
  process.exitCode = 1
} finally {
  await ctx.close().catch(() => {})
  await browser.close().catch(() => {})
  console.log('\n--- console logs ---')
  if (logs.length === 0) console.log('(sin errores ni warnings de consola)')
  else logs.slice(0, 80).forEach((l) => console.log(l))
}
