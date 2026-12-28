import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getRepository, isDemoMode } from '../data'
import type { Repository } from '../data/repository'
import { todayISO } from '../lib/dates'
import { computeLedger } from '../lib/engine'
import type { Ledger, Profile, RentalData } from '../lib/types'

export type ToastKind = 'success' | 'error' | 'info'
export interface Toast {
  id: number
  kind: ToastKind
  message: string
}

interface AppContextValue {
  demo: boolean
  profile: Profile | null
  data: RentalData | null
  ledger: Ledger | null
  asOf: string
  /** true mientras se resuelve la sesión inicial. */
  booting: boolean
  /** true mientras se cargan los datos de una sesión ya autenticada. */
  loadingData: boolean
  authBusy: boolean
  /** Error de configuración inicial (variables faltantes, etc.). */
  initError: string | null
  toasts: Toast[]
  signIn: (username: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
  toast: (kind: ToastKind, message: string) => void
  dismissToast: (id: number) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp debe usarse dentro de <AppProvider>')
  return ctx
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [repo, setRepo] = useState<Repository | null>(null)
  const [initError, setInitError] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [data, setData] = useState<RentalData | null>(null)
  const [booting, setBooting] = useState(true)
  const [loadingData, setLoadingData] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [asOf, setAsOf] = useState(() => todayISO())
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const toast = useCallback((kind: ToastKind, message: string) => {
    const id = ++toastId.current
    setToasts((prev) => [...prev, { id, kind, message }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, kind === 'error' ? 6500 : 4200)
  }, [])

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const loadData = useCallback(async (r: Repository) => {
    setLoadingData(true)
    try {
      const d = await r.fetchData()
      if (mounted.current) setData(d)
    } finally {
      if (mounted.current) setLoadingData(false)
    }
  }, [])

  // Arranque: crear repositorio y recuperar sesión.
  useEffect(() => {
    let r: Repository
    try {
      r = getRepository()
    } catch (error) {
      setInitError(messageOf(error))
      setBooting(false)
      return
    }
    setRepo(r)
    ;(async () => {
      try {
        const p = await r.getCurrentProfile()
        if (!mounted.current) return
        if (p) {
          setProfile(p)
          await loadData(r)
        }
      } catch (error) {
        if (mounted.current) {
          toast('error', messageOf(error))
          setProfile(null)
        }
      } finally {
        if (mounted.current) setBooting(false)
      }
    })()
  }, [loadData, toast])

  // Realtime: cualquier cambio en la base refresca los datos (con pequeño debounce).
  useEffect(() => {
    if (!repo || !profile) return
    let timer: number | undefined
    const unsubscribe = repo.subscribe(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void loadData(repo).catch((error) => {
          if (mounted.current) toast('error', messageOf(error))
        })
      }, 250)
    })
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
    }
  }, [repo, profile, loadData, toast])

  // Refrescar "hoy" si la app queda abierta (zona Argentina).
  useEffect(() => {
    const tick = () => {
      const now = todayISO()
      setAsOf((prev) => (prev === now ? prev : now))
    }
    const interval = window.setInterval(tick, 60_000)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const signIn = useCallback(
    async (username: string, password: string) => {
      if (!repo) throw new Error('La aplicación no está configurada.')
      setAuthBusy(true)
      try {
        const p = await repo.signIn(username, password)
        if (!mounted.current) return
        setProfile(p)
        try {
          await loadData(repo)
        } catch (error) {
          // Si autenticó pero los datos no cargan (seed faltante, red, etc.),
          // no dejamos la app colgada en "Cargando…": cerramos sesión y propalamos el error.
          if (mounted.current) {
            setProfile(null)
            setData(null)
          }
          try {
            await repo.signOut()
          } catch {
            /* noop */
          }
          throw error
        }
      } finally {
        if (mounted.current) setAuthBusy(false)
      }
    },
    [repo, loadData],
  )

  const signOut = useCallback(async () => {
    if (!repo) return
    try {
      await repo.signOut()
    } finally {
      setProfile(null)
      setData(null)
    }
  }, [repo])

  const refresh = useCallback(async () => {
    if (!repo) return
    await loadData(repo)
  }, [repo, loadData])

  const ledger = useMemo(() => (data ? computeLedger(data, asOf) : null), [data, asOf])

  const value: AppContextValue = {
    demo: isDemoMode(),
    profile,
    data,
    ledger,
    asOf,
    booting,
    loadingData,
    authBusy,
    initError,
    toasts,
    signIn,
    signOut,
    refresh,
    toast,
    dismissToast,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
