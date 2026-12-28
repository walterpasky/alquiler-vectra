#!/usr/bin/env node
/**
 * Crea (o actualiza) los dos usuarios de acceso en Supabase Auth y sus perfiles
 * en public.profiles. Usa la Admin API con la SERVICE ROLE KEY: ejecutar SOLO
 * localmente, nunca en el navegador ni en el repositorio.
 *
 * Uso (PowerShell):
 *   $env:SUPABASE_URL='https://xxxx.supabase.co'
 *   $env:SUPABASE_SERVICE_ROLE_KEY='...'
 *   $env:OWNER_PASSWORD='...'; $env:DRIVER_PASSWORD='...'
 *   node scripts/provision-users.mjs
 *
 * O bien, con un archivo local ignorado por git (.env.provision.local):
 *   node --env-file=.env.provision.local scripts/provision-users.mjs
 *
 * Variables opcionales:
 *   OWNER_USERNAME (walter), OWNER_NAME (Walter Pascual)
 *   DRIVER_USERNAME (jonathan), DRIVER_NAME (Jonathan Torrel)
 *   AUTH_EMAIL_DOMAIN (alquiler.local)
 */

const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '')
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const domain = (process.env.AUTH_EMAIL_DOMAIN || 'alquiler.local').trim().toLowerCase()

function fail(message) {
  console.error('\nERROR: ' + message)
  process.exit(1)
}

if (!url) fail('Falta SUPABASE_URL (Project Settings → API → Project URL).')
if (!serviceKey) fail('Falta SUPABASE_SERVICE_ROLE_KEY (Project Settings → API → service_role, secreto).')
if (!domain.includes('.')) fail('AUTH_EMAIL_DOMAIN debe ser un dominio interno, p. ej. alquiler.local.')

const ownerPassword = process.env.OWNER_PASSWORD || ''
const driverPassword = process.env.DRIVER_PASSWORD || ''
if (!ownerPassword || !driverPassword) {
  fail(
    'Faltan OWNER_PASSWORD y/o DRIVER_PASSWORD. Elegí contraseñas de al menos 8 caracteres.\n' +
      'Ejemplo:  $env:OWNER_PASSWORD="..."; $env:DRIVER_PASSWORD="..."; node scripts/provision-users.mjs',
  )
}
if (ownerPassword.length < 8 || driverPassword.length < 8) {
  fail('Las contraseñas deben tener al menos 8 caracteres.')
}
if (ownerPassword === driverPassword) {
  fail('El dueño y el conductor deben tener contraseñas distintas.')
}

const users = [
  {
    role: 'owner',
    username: (process.env.OWNER_USERNAME || 'walter').trim().toLowerCase(),
    displayName: process.env.OWNER_NAME || 'Walter Pascual',
    password: ownerPassword,
  },
  {
    role: 'driver',
    username: (process.env.DRIVER_USERNAME || 'jonathan').trim().toLowerCase(),
    displayName: process.env.DRIVER_NAME || 'Jonathan Torrel',
    password: driverPassword,
  },
]

if (new Set(users.map((u) => u.username)).size !== users.length) {
  fail('Los nombres de usuario deben ser distintos.')
}
for (const u of users) {
  if (!/^[a-z0-9._-]{2,40}$/.test(u.username)) {
    fail(`Nombre de usuario inválido: ${u.username}. Usá minúsculas, números, punto, guion o guion bajo.`)
  }
}

async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(url + path, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* respuesta no JSON */
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} → HTTP ${res.status}: ${text.slice(0, 500)}`)
  }
  return data
}

async function listAllUsers() {
  const all = []
  for (let page = 1; page <= 50; page++) {
    const data = await api(`/auth/v1/admin/users?page=${page}&per_page=200`)
    const chunk = Array.isArray(data) ? data : data?.users ?? []
    all.push(...chunk)
    if (chunk.length < 200) break
  }
  return all
}

try {
  console.log(`Conectando con ${url} ...`)
  const existing = await listAllUsers()
  console.log(`Usuarios existentes en Auth: ${existing.length}`)

  for (const u of users) {
    const email = `${u.username}@${domain}`
    let found = existing.find((x) => (x.email || '').toLowerCase() === email)

    if (found) {
      await api(`/auth/v1/admin/users/${found.id}`, {
        method: 'PUT',
        body: {
          password: u.password,
          email_confirm: true,
          user_metadata: { username: u.username, display_name: u.displayName, role: u.role },
        },
      })
      console.log(`· Auth actualizado: ${email}`)
    } else {
      found = await api('/auth/v1/admin/users', {
        method: 'POST',
        body: {
          email,
          password: u.password,
          email_confirm: true,
          user_metadata: { username: u.username, display_name: u.displayName, role: u.role },
        },
      })
      console.log(`· Auth creado: ${email}`)
      // La Admin API puede devolver { user: {...} } o el usuario directo.
      found = found?.user ?? found
    }

    if (!found?.id) throw new Error('Supabase no devolvió el id del usuario creado/actualizado.')

    // Upsert del perfil (service_role saltea RLS).
    await api('/rest/v1/profiles?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: [
        {
          id: found.id,
          username: u.username,
          display_name: u.displayName,
          role: u.role,
        },
      ],
    })
    console.log(`  perfil '${u.username}' → rol ${u.role}`)
  }

  console.log('\nListo. Ya podés iniciar sesión con usuario y contraseña (sin email).')
  console.log('Recordá cargar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local / GitHub.')
} catch (err) {
  console.error('\nERROR:', err instanceof Error ? err.message : err)
  process.exitCode = 1
}
