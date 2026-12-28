import pg from 'pg'

const c = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } })
try {
  await c.connect()
  const t = await c.query("select table_name from information_schema.tables where table_schema='auth' order by 1")
  console.log('auth tables:', t.rows.map((r) => r.table_name).join(', '))
  try {
    const cfg = await c.query('select * from auth.config limit 1')
    if (cfg.rows[0]) console.log('auth.config cols:', Object.keys(cfg.rows[0]).join(', '))
    const reg = cfg.rows[0] || {}
    const filtered = Object.fromEntries(Object.entries(reg).filter(([k]) => /signup|email|confirm|autoconfirm/i.test(k)))
    console.log('signup-related:', filtered)
  } catch (e) {
    console.log('auth.config error:', e.message)
  }
  try {
    const g = await c.query("select proname from pg_proc where pronamespace='auth'::regnamespace order by 1")
    console.log('auth functions:', g.rows.map((r) => r.proname).slice(0, 80).join(', '))
  } catch (e) { console.log(e.message) }
} finally {
  await c.end().catch(() => {})
}
