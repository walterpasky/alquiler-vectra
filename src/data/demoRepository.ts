import { buildSeedData, DEMO_USERS } from '../lib/seed'
import type { InterestRate, Payment, RentalData, UfRate } from '../lib/types'
import type {
  InterestRateInput,
  PaymentInput,
  Repository,
  UfRateInput,
  WeekPatch,
} from './repository'

const DATA_KEY = 'alquiler-vectra:demo:data:v2'
const SESSION_KEY = 'alquiler-vectra:demo:session:v2'

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `demo-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Repositorio local (localStorage) para probar la app sin Supabase. */
export function createDemoRepository(): Repository {
  let cache: RentalData | null = null
  const listeners = new Set<() => void>()

  function persist() {
    if (!cache) return
    localStorage.setItem(DATA_KEY, JSON.stringify(cache))
  }

  function emit() {
    for (const listener of listeners) listener()
  }

  function load(): RentalData {
    if (cache) return cache
    try {
      const raw = localStorage.getItem(DATA_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as RentalData
        if (parsed && parsed.contract && Array.isArray(parsed.weeks) && parsed.weeks.length > 0) {
          cache = parsed
          return cache
        }
      }
    } catch {
      // si el demo local está corrupto, se reconstruye con los datos iniciales
    }
    cache = buildSeedData()
    persist()
    return cache
  }

  function commit() {
    persist()
    emit()
  }

  return {
    kind: 'demo',

    async getCurrentProfile() {
      try {
        const raw = localStorage.getItem(SESSION_KEY)
        if (!raw) return null
        const { username } = JSON.parse(raw) as { username?: string }
        const found = DEMO_USERS.find((u) => u.profile.username === username)
        return found ? { ...found.profile } : null
      } catch {
        return null
      }
    },

    async signIn(username, password) {
      const clean = username.trim().toLowerCase()
      const found = DEMO_USERS.find((u) => u.profile.username === clean)
      if (!found || found.password !== password) {
        throw new Error('Usuario o contraseña incorrectos.')
      }
      localStorage.setItem(SESSION_KEY, JSON.stringify({ username: found.profile.username }))
      return { ...found.profile }
    },

    async signOut() {
      localStorage.removeItem(SESSION_KEY)
    },

    async fetchData() {
      return clone(load())
    },

    async updateWeek(id: string, patch: WeekPatch) {
      const data = load()
      const week = data.weeks.find((w) => w.id === id)
      if (!week) throw new Error('No se encontró la semana.')
      if (patch.tolls !== undefined) week.tolls = patch.tolls
      if (patch.extraCharges !== undefined) week.extraCharges = patch.extraCharges
      if (patch.discounts !== undefined) week.discounts = patch.discounts
      if (patch.notes !== undefined) week.notes = patch.notes
      week.updatedAt = new Date().toISOString()
      commit()
    },

    async addPayment(input: PaymentInput) {
      const data = load()
      const payment: Payment = {
        id: uid(),
        paymentDate: input.paymentDate,
        amount: input.amount,
        method: input.method,
        reference: input.reference,
        notes: input.notes,
        createdAt: new Date().toISOString(),
      }
      data.payments.push(payment)
      commit()
    },

    async updatePayment(id: string, input: PaymentInput) {
      const data = load()
      const p = data.payments.find((x) => x.id === id)
      if (!p) throw new Error('No se encontró el pago.')
      p.paymentDate = input.paymentDate
      p.amount = input.amount
      p.method = input.method
      p.reference = input.reference
      p.notes = input.notes
      commit()
    },

    async deletePayment(id: string) {
      const data = load()
      data.payments = data.payments.filter((p) => p.id !== id)
      commit()
    },

    async addUfRate(input: UfRateInput) {
      const data = load()
      if (data.ufRates.some((r) => r.effectiveFrom === input.effectiveFrom)) {
        throw new Error('Ya existe una UF con esa fecha de vigencia. Eliminá la anterior para reemplazarla.')
      }
      const rate: UfRate = {
        id: uid(),
        effectiveFrom: input.effectiveFrom,
        value: input.value,
        note: input.note,
      }
      data.ufRates.push(rate)
      commit()
    },

    async deleteUfRate(id: string) {
      const data = load()
      data.ufRates = data.ufRates.filter((r) => r.id !== id)
      commit()
    },

    async addInterestRate(input: InterestRateInput) {
      const data = load()
      if (data.interestRates.some((r) => r.effectiveFrom === input.effectiveFrom)) {
        throw new Error('Ya existe una tasa con esa fecha de vigencia. Eliminá la anterior para reemplazarla.')
      }
      const rate: InterestRate = {
        id: uid(),
        effectiveFrom: input.effectiveFrom,
        ratePercent: input.ratePercent,
        basis: input.basis,
        note: input.note,
      }
      data.interestRates.push(rate)
      commit()
    },

    async deleteInterestRate(id: string) {
      const data = load()
      data.interestRates = data.interestRates.filter((r) => r.id !== id)
      commit()
    },

    async changePassword() {
      throw new Error('El modo demostración no permite cambiar contraseñas.')
    },

    subscribe(onChange) {
      listeners.add(onChange)
      const onStorage = (e: StorageEvent) => {
        if (e.key === DATA_KEY) {
          cache = null
          onChange()
        }
      }
      window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(onChange)
        window.removeEventListener('storage', onStorage)
      }
    },
  }
}

/** Útil para reiniciar la demo desde la consola. */
export function resetDemoData(): void {
  localStorage.removeItem(DATA_KEY)
  localStorage.removeItem(SESSION_KEY)
}
