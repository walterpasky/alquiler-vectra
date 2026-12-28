#!/usr/bin/env node
/**
 * Aplica supabase/01_schema.sql y supabase/02_seed.sql sobre la base de Supabase
 * usando la cadena de conexión Postgres (Session pooler o directa).
 *
 * Uso:
 *   $env:SUPABASE_DB_URL='postgresql://postgres.xxxx:CLAVE@aws-0-...pooler.supabase.com:5432/postgres'
 *   node scripts/apply-sql.mjs
 *
 * Alternativa sin este script: pegar ambos archivos en Supabase → SQL Editor.
 * Es idempotente: se puede volver a ejecutar sin borrar datos.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Client } = pg
const here = path.dirname(fileURLToPath(import.meta.url))
const connectionString = process.env.SUPABASE_DB_URL || ''

if (!connectionString) {
  console.error('ERROR: falta SUPABASE_DB_URL (Supabase → Connect → Session pooler / URI).')
  process.exit(1)
}

const client = new Client({
  connectionString,
  ssl: /sslmode=disable/i.test(connectionString) ? false : { rejectUnauthorized: false },
})

try {
  await client.connect()
  console.log('Conectado a Postgres.')
  for (const file of ['01_schema.sql', '02_seed.sql']) {
    const full = path.join(here, '..', 'supabase', file)
    const sql = fs.readFileSync(full, 'utf8')
    await client.query(sql)
    console.log(`Aplicado: supabase/${file}`)
  }
  const counts = await client.query(`
    select
      (select count(*) from public.weeks) as weeks,
      (select count(*) from public.payments) as payments,
      (select count(*) from public.uf_rates) as uf_rates,
      (select count(*) from public.interest_rates) as interest_rates
  `)
  console.log('Verificación:', counts.rows[0])
  console.log('Listo. Ahora ejecutá scripts/provision-users.mjs para crear los dos usuarios.')
} catch (err) {
  console.error('ERROR aplicando SQL:', err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await client.end().catch(() => {})
}
