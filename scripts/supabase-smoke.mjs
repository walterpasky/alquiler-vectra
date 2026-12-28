#!/usr/bin/env node
/**
 * Smoke test contra el proyecto Supabase real (usa la clave pública/publishable).
 * Verifica: lectura autenticada de las tablas sembradas, login de ambos perfiles,
 * y que el conductor NO pueda escribir (RLS).
 *
 * Requiere: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (o SUPABASE_ANON_KEY) y
 * ../_secrets/credenciales-app.json (generado al provisionar).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY
const domain = process.env.AUTH_EMAIL_DOMAIN || 'alquiler.local'
if (!url || !key) {
  console.error('Faltan SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY (usar --env-file=.env.provision.local).')
  process.exit(1)
}

const here = path.dirname(fileURLToPath(import.meta.url))
const credPath = path.resolve(here, '..', '..', '_secrets', 'credenciales-app.json')
const creds = JSON.parse(fs.readFileSync(credPath, 'utf8'))
const owner = creds.usuarios.find((u) => u.username === 'walter')
const driver = creds.usuarios.find((u) => u.username === 'jonathan')
if (!owner || !driver) throw new Error('No están las credenciales de walter/jonathan en _secrets/credenciales-app.json')

function anonClient() {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

let failures = 0
const ok = (cond, msg) => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} - ${msg}`)
  if (!cond) failures++
}

// 1) Sin sesión no se leen datos (RLS).
{
  const anon = anonClient()
  const denied = (error) => !error || error.code === '42501' || /permission denied/i.test(error.message || '')
  const { data, error } = await anon.from('weeks').select('id').limit(1)
  ok(denied(error) && (!data || data.length === 0), `anónimo no lee weeks (data=${data?.length ?? 'null'}, error=${error?.code ?? 'none'})`)
  const c = await anon.from('contracts').select('id')
  ok(denied(c.error) && (!c.data || c.data.length === 0), 'anónimo no lee contracts')
}

// 2) Login dueño y lectura de datos sembrados.
const ownerClient = anonClient()
{
  const { data, error } = await ownerClient.auth.signInWithPassword({ email: `walter@${domain}`, password: owner.password })
  ok(!error && !!data?.user, `login real de walter (${error?.message ?? 'sin error'})`)
  const [contracts, weeks, payments, uf, rates, profiles] = await Promise.all([
    ownerClient.from('contracts').select('*'),
    ownerClient.from('weeks').select('*').order('week_no'),
    ownerClient.from('payments').select('*'),
    ownerClient.from('uf_rates').select('*'),
    ownerClient.from('interest_rates').select('*'),
    ownerClient.from('profiles').select('*'),
  ])
  ok(contracts.data?.length === 1, `contracts: ${contracts.data?.length}`)
  ok(weeks.data?.length === 52, `weeks: ${weeks.data?.length}`)
  ok(payments.data?.length === 5, `payments: ${payments.data?.length}`)
  ok(uf.data?.length === 1 && rates.data?.length === 1, `uf_rates: ${uf.data?.length}, interest_rates: ${rates.data?.length}`)
  ok(profiles.data?.length === 2, `profiles: ${profiles.data?.length}`)
  ok(weeks.data?.[0]?.week_no === 1 && Number(weeks.data?.[0]?.debt_installment) === 193468, 'semana 1 cuota 193468')
  ok(weeks.data?.[5]?.week_no === 6 && Number(weeks.data?.[5]?.debt_installment) === 150000, 'semana 6 cuota 150000')
  ok(weeks.data?.[26]?.debt_installment && Number(weeks.data?.[26]?.debt_installment) === 150000, 'semana 27 cuota 150000')
  ok(Number(weeks.data?.[27]?.debt_installment) === 0, 'semana 28 sin cuota')
  const p0 = payments.data?.find((p) => p.payment_date === '2026-11-26')
  ok(Number(p0?.amount) === 450868, 'pago semana 1 = 450868')
}

// 3) Login conductor y bloqueos RLS.
const driverClient = anonClient()
{
  const { data, error } = await driverClient.auth.signInWithPassword({ email: `jonathan@${domain}`, password: driver.password })
  ok(!error && !!data?.user, `login real de jonathan (${error?.message ?? 'sin error'})`)
  const me = await driverClient.from('profiles').select('role, username').eq('id', data?.user?.id ?? '00000000-0000-0000-0000-000000000000').maybeSingle()
  ok(me.data?.role === 'driver' && me.data?.username === 'jonathan', 'perfil de jonathan es driver')

  const reading = await driverClient.from('weeks').select('week_no').order('week_no').limit(3)
  ok(reading.data?.length === 3, 'conductor sí puede leer weeks')

  // INSERT de pago: debe ser rechazado por RLS.
  const ins = await driverClient.from('payments').insert({ payment_date: '2026-12-27', amount: 1 }).select('id')
  ok(!!ins.error, `conductor NO puede insertar pagos (error: ${ins.error?.code ?? 'ninguno'})`)

  // UPDATE de semana: RLS filtra la fila (0 filas) y no modifica el dato.
  const upd = await driverClient.from('weeks').update({ tolls: 999999 }).eq('week_no', 6).select('id')
  ok(!upd.error && (!upd.data || upd.data.length === 0), `conductor NO actualiza weeks (filas=${upd.data?.length ?? 'null'}, error=${upd.error?.code ?? 'none'})`)

  // UPDATE de UF: también bloqueado.
  const updUf = await driverClient.from('uf_rates').update({ value: 1 }).eq('effective_from', '2026-11-01').select('id')
  ok(!updUf.error && (!updUf.data || updUf.data.length === 0), 'conductor NO actualiza uf_rates')

  // DELETE de pago: bloqueado.
  const del = await driverClient.from('payments').delete().eq('payment_date', '2026-11-26').select('id')
  ok(!del.error && (!del.data || del.data.length === 0), 'conductor NO elimina pagos')
}

// 4) El dueño confirma que nada cambió.
{
  const w6 = await ownerClient.from('weeks').select('tolls').eq('week_no', 6).maybeSingle()
  ok(Number(w6.data?.tolls) === 0, 'week 6 tolls sigue en 0 después del intento del conductor')
  const uf = await ownerClient.from('uf_rates').select('value').eq('effective_from', '2026-11-01').maybeSingle()
  ok(Number(uf.data?.value) === 2340, 'UF sigue en 2340')
  const pay = await ownerClient.from('payments').select('id').eq('payment_date', '2026-11-26')
  ok(pay.data?.length === 1, 'el pago de noviembre sigue existiendo')
}

await ownerClient.auth.signOut()
await driverClient.auth.signOut()
console.log(failures === 0 ? '\nSMOKE SUPABASE OK' : `\nSMOKE CON ${failures} FALLAS`)
process.exit(failures === 0 ? 0 : 1)
