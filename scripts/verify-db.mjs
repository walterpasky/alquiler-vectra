#!/usr/bin/env node
/** Chequeo rápido del estado de la base (requiere SUPABASE_DB_URL). */
import pg from 'pg'

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false },
})
try {
  await client.connect()
  const { rows } = await client.query(`
    select
      (select count(*)::int from public.payments) as payments,
      (select count(*)::int from public.weeks) as weeks,
      (select tolls from public.weeks where week_no = 6) as week6_tolls,
      (select value from public.uf_rates where effective_from = '2026-11-01') as uf,
      (select count(*)::int from public.profiles) as profiles,
      (select count(*)::int from auth.users) as auth_users
  `)
  console.log(rows[0])
  const payments = await client.query('select payment_date, amount from public.payments order by payment_date')
  console.log(payments.rows.map((p) => `${p.payment_date}: ${p.amount}`).join('\n'))
} catch (err) {
  console.error('ERROR:', err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
