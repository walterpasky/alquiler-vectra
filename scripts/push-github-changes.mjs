#!/usr/bin/env node
/**
 * Sube al repo walterpasky/alquiler-vectra los archivos indicados, como un commit
 * sobre main (Git Data API), y espera el deploy de GitHub Pages.
 *
 * Uso: node scripts/push-github-changes.mjs README.md docs/PRUEBAS.md ...
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const secretsDir = path.resolve(root, '..', '_secrets')
const token = fs.readFileSync(path.join(secretsDir, 'github-token.txt'), 'utf8').trim()
const owner = 'walterpasky'
const repo = 'alquiler-vectra'
const paths = process.argv.slice(2)
if (paths.length === 0) {
  console.error('Indicá al menos un archivo relativo al proyecto.')
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function gh(method, route, body) {
  const res = await fetch('https://api.github.com' + route, {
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
  try { data = text ? JSON.parse(text) : null } catch {}
  if (!res.ok) throw new Error(`GitHub ${method} ${route} → ${res.status}: ${text.slice(0, 400)}`)
  return data
}

const ref = await gh('GET', `/repos/${owner}/${repo}/git/ref/heads/main`)
const parent = ref.object.sha
const parentCommit = await gh('GET', `/repos/${owner}/${repo}/git/commits/${parent}`)

const entries = []
for (const rel of paths) {
  const buf = fs.readFileSync(path.join(root, rel))
  const blob = await gh('POST', `/repos/${owner}/${repo}/git/blobs`, {
    content: buf.toString('base64'),
    encoding: 'base64',
  })
  entries.push({ path: rel.replace(/\\/g, '/'), mode: '100644', type: 'blob', sha: blob.sha })
  console.log('  blob', rel, buf.length, 'bytes')
}

const tree = await gh('POST', `/repos/${owner}/${repo}/git/trees`, {
  base_tree: parentCommit.tree.sha,
  tree: entries,
})
const me = await gh('GET', '/user')
const commit = await gh('POST', `/repos/${owner}/${repo}/git/commits`, {
  message: 'docs: URL pública, verificación real de Supabase/RLS/Realtime y estado publicado',
  tree: tree.sha,
  parents: [parent],
  author: { name: 'Walter Pascual', email: `${me.id}+${me.login}@users.noreply.github.com` },
  committer: { name: 'Walter Pascual', email: `${me.id}+${me.login}@users.noreply.github.com` },
})
await gh('PATCH', `/repos/${owner}/${repo}/git/refs/heads/main`, { sha: commit.sha, force: false })
console.log('Commit:', commit.sha)

// homepage del repo = Pages
try {
  await gh('PATCH', `/repos/${owner}/${repo}`, { homepage: `https://${owner}.github.io/${repo}/` })
} catch {}

// Esperar el run disparado por este push
let run = null
for (let i = 0; i < 20 && !run; i++) {
  await sleep(2000)
  const runs = await gh('GET', `/repos/${owner}/${repo}/actions/runs?branch=main&per_page=10`)
  run = (runs.workflow_runs || []).find((r) => r.head_sha === commit.sha) || null
}
if (!run) throw new Error('No apareció el run del push.')
console.log('Run:', run.html_url)
for (let i = 0; i < 60; i++) {
  if (run.status === 'completed') break
  await sleep(6000)
  run = await gh('GET', `/repos/${owner}/${repo}/actions/runs/${run.id}`)
  console.log(' ', i + 1, run.status, run.conclusion ?? '—')
}
if (run.status !== 'completed' || run.conclusion !== 'success') {
  const jobs = await gh('GET', `/repos/${owner}/${repo}/actions/runs/${run.id}/jobs`)
  for (const j of jobs.jobs || []) {
    console.log('JOB', j.name, j.conclusion)
    for (const s of j.steps || []) console.log('   ', s.name, '=>', s.conclusion)
  }
  throw new Error('El workflow no terminó OK')
}
console.log('Workflow del commit OK ✅')
console.log('URL: https://' + owner + '.github.io/' + repo + '/')
