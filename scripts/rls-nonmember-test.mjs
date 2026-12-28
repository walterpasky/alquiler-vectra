#!/usr/bin/env node
/**
 * Simula un registro público: crea un usuario de Auth SIN fila en profiles,
 * verifica que con sesión válida no pueda leer ni escribir nada, y lo elimina.
 */
import { createClient } from '@supabase/supabase-js'
import crypto from 'node:crypto'

const url = process.env.SUPABASE_URL
const pub = process.env.SUPABASE_PUBLISHABLE_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !pub || !service) throw new Error('Faltan variables SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / SUPABASE_SERVICE_ROLE_KEY')

const email = `intruso.${Date.now()}@alquiler.local`
const password = crypto.randomBytes(18).toString('base64url')
const adminHeaders = { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }
let userId = null
let failures = 0
const check = (cond, msg) => { console.log((cond ? 'OK   - ' : 'FAIL - ') + msg); if (!cond) failures++ }

try {
  const createRes = await fetch(url + '/auth/v1/admin/users', {
    method: 'POST', headers: adminHeaders,
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { username: 'intruso' } }),
  })
  const created = await createRes.json()
  userId = created.id || created.user?.id
  if (!userId) throw new Error('No se creó el usuario de prueba: ' + JSON.stringify(created).slice(0, 300))
  console.log('Usuario temporal sin perfil creado.')

  const stranger = createClient(url, pub, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: signIn, error: signInErr } = await stranger.auth.signInWithPassword({ email, password })
  check(!signInErr && !!signIn?.user, 'el usuario sin perfil puede autenticarse (así sería un signup público)')

  for (const table of ['weeks', 'contracts', 'payments', 'uf_rates', 'interest_rates', 'profiles']) {
    const { data, error } = await stranger.from(table).select('*').limit(3)
    check((!data || data.length === 0), `${table}: devuelve 0 filas (data=${data?.length ?? 'null'}, error=${error?.code ?? 'none'})`)
  }

  const ins = await stranger.from('payments').insert({ payment_date: '2026-12-27', amount: 1 }).select('id')
  check(!!ins.error, `insert de pago rechazado (${ins.error?.code ?? 'sin error'})`)
  const upd = await stranger.from('weeks').update({ tolls: 123 }).eq('week_no', 6).select('id')
  check(!upd.error && (!upd.data || upd.data.length === 0), 'update de semana no afecta filas')
} finally {
  if (userId) {
    const del = await fetch(url + '/auth/v1/admin/users/' + userId, { method: 'DELETE', headers: adminHeaders })
    console.log('Usuario temporal eliminado:', del.status)
  }
}
console.log(failures === 0 ? '\nRLS NO-MEMBER OK' : `\nRLS NO-MEMBER CON ${failures} FALLAS`)
process.exit(failures === 0 ? 0 : 1)
