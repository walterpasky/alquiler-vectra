import { createDemoRepository } from './demoRepository'
import type { Repository } from './repository'
import { createSupabaseRepository } from './supabaseRepository'

export type { Repository } from './repository'

let singleton: Repository | null = null

export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO === 'true'
}

/** true si hay variables para conectarse a Supabase. */
export function hasSupabaseConfig(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
}

/**
 * Devuelve el repositorio configurado:
 *  - VITE_DEMO=true → demo local (localStorage)
 *  - si no → Supabase (falla con un mensaje claro si faltan variables)
 */
export function getRepository(): Repository {
  if (singleton) return singleton

  if (isDemoMode()) {
    singleton = createDemoRepository()
    return singleton
  }

  const url = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    throw new Error('Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (o activar VITE_DEMO=true para una demo local).')
  }
  const emailDomain = import.meta.env.VITE_AUTH_EMAIL_DOMAIN || 'alquiler.local'
  singleton = createSupabaseRepository({ url, anonKey, emailDomain })
  return singleton
}

/** Sólo para tests. */
export function __resetRepositoryForTests(): void {
  singleton = null
}
