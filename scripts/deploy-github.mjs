#!/usr/bin/env node
/**
 * Publica Alquiler Vectra en GitHub Pages usando la API de GitHub (sin git local).
 *
 * Requiere:
 *   ../_secrets/github-token.txt          PAT clásico con scopes repo + workflow
 *   ../_secrets/supabase-project-url.txt
 *   ../_secrets/supabase-publishable-key.txt
 *   ../_secrets/supabase-secret-key.txt   (sólo para el escaneo de seguridad)
 *   ../_secrets/credenciales-app.json     (sólo para el escaneo de seguridad)
 *
 * Crea (si no existe) el repo público walterpasky/alquiler-vectra, hace un commit
 * inicial con el proyecto, configura Pages por Actions, setea las variables
 * VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY y espera el deploy.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import crypto from 'node:crypto'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const secretsDir = path.resolve(root, '..', '_secrets')
const readSecret = (name) => fs.readFileSync(path.join(secretsDir, name), 'utf8').trim()

const token = readSecret('github-token.txt')
const projectUrl = readSecret('supabase-project-url.txt')
const publishable = readSecret('supabase-publishable-key.txt')
const secretKey = readSecret('supabase-secret-key.txt')
const creds = JSON.parse(fs.readFileSync(path.join(secretsDir, 'credenciales-app.json'), 'utf8'))
const appPasswords = creds.usuarios.map((u) => u.password)
const dbPassword = fs.existsSync(path.join(secretsDir, 'supabase-db-password.txt'))
  ? fs.readFileSync(path.join(secretsDir, 'supabase-db-password.txt'), 'utf8').trim()
  : ''
const leakNeedles = [token, secretKey, dbPassword, ...appPasswords].filter((x) => x && x.length >= 12)

const API = 'https://api.github.com'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function gh(method, route, body) {
  const res = await fetch(API + route, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* no JSON */
  }
  if (!res.ok) {
    const err = new Error(`GitHub ${method} ${route} → ${res.status}: ${text.slice(0, 500)}`)
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

async function ghStatus(method, route) {
  const res = await fetch(API + route, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })
  return res.status
}

// ---------- 1. Recolectar archivos del proyecto (sin secretos ni artefactos) ----------
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.pnpm-store', '.vite', 'screenshots', '.git', 'coverage'])
const EXCLUDED_FILES = new Set([
  '.env.local',
  '.env.production.local',
  '.env.provision.local',
  '.chrome-test.pid',
  'chrome-launch.log',
  'chrome-launch.err',
])

function walk(dir, rel = '') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relPath = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue
      out.push(...walk(path.join(dir, entry.name), relPath))
    } else if (entry.isFile()) {
      if (EXCLUDED_FILES.has(entry.name)) continue
      if (entry.name.startsWith('.env.') && entry.name !== '.env.example') continue
      if (entry.name.endsWith('.tsbuildinfo')) continue
      out.push(relPath)
    }
  }
  return out
}

const files = walk(root).sort()
let totalBytes = 0
for (const rel of files) {
  const buf = fs.readFileSync(path.join(root, rel))
  totalBytes += buf.length
  // Escaneo: ningún archivo del repo debe contener una clave/contraseña real.
  const text = buf.toString('utf8')
  for (const needle of leakNeedles) {
    if (text.includes(needle)) {
      console.error(`SEGURIDAD: el archivo ${rel} contiene un secreto local. Abortando.`)
      process.exit(1)
    }
  }
}
console.log(`Archivos a subir: ${files.length} (${(totalBytes / 1024).toFixed(0)} KB). Escaneo de secretos OK.`)
if (files.length > 250) throw new Error('Demasiados archivos; revisar exclusiones.')

// ---------- 2. Usuario y repo ----------
const me = await gh('GET', '/user')
const owner = me.login
const repo = 'alquiler-vectra'
console.log(`GitHub: ${owner}`)

let repoInfo = null
try {
  repoInfo = await gh('GET', `/repos/${owner}/${repo}`)
} catch (err) {
  if (err.status !== 404) throw err
}

if (!repoInfo) {
  repoInfo = await gh('POST', '/user/repos', {
    name: repo,
    description: 'Alquiler Vectra KLN989 · gestión del contrato de alquiler (dueño y conductor) · React + Supabase',
    private: false,
    has_issues: false,
    has_projects: false,
    has_wiki: false,
    auto_init: false,
  })
  console.log(`Repositorio creado: ${repoInfo.html_url}`)
} else {
  console.log(`Repositorio existente: ${repoInfo.html_url} (se reutiliza)`)
}

// La Git Data API no permite crear blobs en un repo totalmente vacío (409).
// Si no existe la rama main, creamos un commit inicial con el README vía Contents API.
try {
  await gh('GET', `/repos/${owner}/${repo}/git/ref/heads/main`)
} catch (err) {
  if (err.status !== 409 && err.status !== 404) throw err
  const readmeB64 = fs.readFileSync(path.join(root, 'README.md')).toString('base64')
  await gh('PUT', `/repos/${owner}/${repo}/contents/README.md`, {
    message: 'chore: inicializar repositorio',
    content: readmeB64,
    branch: 'main',
  })
  console.log('Repo vacío: commit inicial de README creado para habilitar la Git Data API.')
}

// ---------- 3. Subir archivos como un único commit (Git Data API) ----------
const treeEntries = []
let done = 0
for (const rel of files) {
  const buf = fs.readFileSync(path.join(root, rel))
  const blob = await gh('POST', `/repos/${owner}/${repo}/git/blobs`, {
    content: buf.toString('base64'),
    encoding: 'base64',
  })
  treeEntries.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha })
  done++
  if (done % 20 === 0 || done === files.length) console.log(`  blobs ${done}/${files.length}`)
}
const tree = await gh('POST', `/repos/${owner}/${repo}/git/trees`, { tree: treeEntries })

let parents = []
try {
  const ref = await gh('GET', `/repos/${owner}/${repo}/git/ref/heads/main`)
  parents = [ref.object.sha]
} catch {
  /* repo vacío */
}
const commit = await gh('POST', `/repos/${owner}/${repo}/git/commits`, {
  message: 'Alquiler Vectra KLN989 · v1.0 (app, Supabase, documentación)',
  tree: tree.sha,
  parents,
  author: { name: 'Walter Pascual', email: `${me.id}+${me.login}@users.noreply.github.com` },
  committer: { name: 'Walter Pascual', email: `${me.id}+${me.login}@users.noreply.github.com` },
})

if (parents.length === 0) {
  await gh('POST', `/repos/${owner}/${repo}/git/refs`, {
    ref: 'refs/heads/main',
    sha: commit.sha,
  })
  console.log('Rama main creada con el commit inicial.')
} else {
  await gh('PATCH', `/repos/${owner}/${repo}/git/refs/heads/main`, { sha: commit.sha, force: true })
  console.log('Rama main actualizada.')
}
await gh('PATCH', `/repos/${owner}/${repo}`, { default_branch: 'main' })

// ---------- 4. GitHub Pages por Actions ----------
const pagesStatus = await ghStatus('GET', `/repos/${owner}/${repo}/pages`)
if (pagesStatus === 404) {
  await gh('POST', `/repos/${owner}/${repo}/pages`, { build_type: 'workflow' })
  console.log('GitHub Pages habilitado (build_type: workflow).')
} else {
  console.log('GitHub Pages ya estaba habilitado; status HTTP', pagesStatus)
}

// ---------- 5. Variables de Actions ----------
async function setVar(name, value) {
  try {
    await gh('GET', `/repos/${owner}/${repo}/actions/variables/${name}`)
    await gh('PATCH', `/repos/${owner}/${repo}/actions/variables/${name}`, { name, value })
    console.log(`  variable actualizada: ${name}`)
  } catch (err) {
    if (err.status !== 404) throw err
    await gh('POST', `/repos/${owner}/${repo}/actions/variables`, { name, value })
    console.log(`  variable creada: ${name}`)
  }
}
await setVar('VITE_SUPABASE_URL', projectUrl)
await setVar('VITE_SUPABASE_ANON_KEY', publishable)

// Verificar que Actions esté permitido.
try {
  const perms = await gh('GET', `/repos/${owner}/${repo}/actions/permissions`)
  console.log('Actions enabled:', perms.enabled, '| allowed:', perms.allowed_actions)
  if (!perms.enabled) {
    await gh('PUT', `/repos/${owner}/${repo}/actions/permissions`, { enabled: true, allowed_actions: 'all' })
    console.log('Actions habilitado por API.')
  }
} catch (err) {
  console.log('No se pudo consultar actions/permissions:', err.message)
}

// ---------- 6. Disparar y esperar el workflow ----------
async function allRuns() {
  const runs = await gh('GET', `/repos/${owner}/${repo}/actions/runs?branch=main&per_page=30`)
  return (runs.workflow_runs || []).filter((r) => r.path === '.github/workflows/deploy.yml')
}
async function latestRun() {
  const runs = await allRuns()
  runs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  return runs[0] || null
}

// El push inicial ya pudo haber disparado un run antes de cargar las variables;
// disparamos uno nuevo ahora que todo está configurado y esperamos ESE run.
const beforeDispatch = Date.now() - 1500
await gh('POST', `/repos/${owner}/${repo}/actions/workflows/deploy.yml/dispatches`, { ref: 'main' })
console.log('workflow_dispatch enviado; esperando que aparezca el run...')
let run = null
for (let i = 0; i < 20 && !run; i++) {
  await sleep(2000)
  const runs = await allRuns()
  run = runs.find((r) => new Date(r.created_at).getTime() >= beforeDispatch) || null
}
if (!run) run = await latestRun()
if (!run) throw new Error('No se pudo iniciar el workflow de deploy.')

console.log(`Workflow run: ${run.html_url}`)
for (let i = 0; i < 60; i++) {
  if (run.status === 'completed') break
  await sleep(8000)
  run = await latestRun()
  console.log(`  [${i + 1}] status=${run?.status} conclusion=${run?.conclusion ?? '—'}`)
}
if (!run || run.status !== 'completed') throw new Error('El workflow no terminó a tiempo.')

if (run.conclusion !== 'success') {
  const jobs = await gh('GET', `/repos/${owner}/${repo}/actions/runs/${run.id}/jobs`)
  for (const job of jobs.jobs || []) {
    console.log(`JOB ${job.name}: ${job.conclusion}`)
    for (const s of job.steps || []) console.log(`   - ${s.name}: ${s.conclusion}`)
  }
  throw new Error(`Workflow concluyó ${run.conclusion}: ${run.html_url}`)
}
console.log('Workflow OK ✅')

// ---------- 7. URL de Pages ----------
const pages = await gh('GET', `/repos/${owner}/${repo}/pages`)
const pagesUrl = (pages.html_url || `https://${owner}.github.io/${repo}/`).replace(/\/?$/, '/')
console.log('PAGES_URL=' + pagesUrl)

// El sitio puede tardar unos segundos en quedar disponible.
let live = false
for (let i = 0; i < 30; i++) {
  try {
    const r = await fetch(pagesUrl + '?v=' + Date.now(), { redirect: 'follow' })
    if (r.status === 200) {
      const html = await r.text()
      if (html.includes('Alquiler Vectra')) {
        live = true
        break
      }
    }
  } catch {
    /* seguimos intentando */
  }
  await sleep(4000)
}
console.log(live ? 'Página en línea ✅' : 'AVISO: Pages aún no devolvió el HTML esperado (puede tardar unos minutos).')

if (live) {
  await gh('PATCH', `/repos/${owner}/${repo}`, { homepage: pagesUrl })
}

fs.writeFileSync(
  path.join(secretsDir, 'deployment.json'),
  JSON.stringify(
    { owner, repo, repoUrl: repoInfo.html_url, pagesUrl, commit: commit.sha, run: run.html_url, live, at: new Date().toISOString() },
    null,
    2,
  ),
)
console.log(JSON.stringify({ repo: repoInfo.html_url, pages: pagesUrl, live }, null, 2))
