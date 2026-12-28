import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js'
import type {
  Contract,
  InterestRate,
  Payment,
  Profile,
  RateBasis,
  RentalData,
  UfRate,
  WeekRecord,
} from '../lib/types'
import type {
  InterestRateInput,
  PaymentInput,
  Repository,
  UfRateInput,
  WeekPatch,
} from './repository'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>

function num(v: unknown): number {
  return Number(v)
}

function strOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : String(v)
}

function mapContract(r: Row): Contract {
  return {
    id: String(r.id),
    title: String(r.title),
    startDate: String(r.start_date),
    termMonths: num(r.term_months),
    weeklyUfUnits: num(r.weekly_uf_units),
    debtFirstInstallment: num(r.debt_first_installment),
    debtRegularInstallment: num(r.debt_regular_installment),
    debtRegularCount: num(r.debt_regular_count),
    notes: strOrNull(r.notes),
  }
}

function mapUf(r: Row): UfRate {
  return {
    id: String(r.id),
    effectiveFrom: String(r.effective_from),
    value: num(r.value),
    note: strOrNull(r.note),
  }
}

function mapInterest(r: Row): InterestRate {
  return {
    id: String(r.id),
    effectiveFrom: String(r.effective_from),
    ratePercent: num(r.rate_percent),
    basis: String(r.basis) as RateBasis,
    note: strOrNull(r.note),
  }
}

function mapWeek(r: Row): WeekRecord {
  return {
    id: String(r.id),
    weekNo: num(r.week_no),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    debtInstallment: num(r.debt_installment),
    tolls: num(r.tolls),
    extraCharges: num(r.extra_charges),
    discounts: num(r.discounts),
    notes: strOrNull(r.notes),
    updatedAt: strOrNull(r.updated_at),
  }
}

function mapPayment(r: Row): Payment {
  return {
    id: String(r.id),
    paymentDate: String(r.payment_date),
    amount: num(r.amount),
    method: strOrNull(r.method),
    reference: strOrNull(r.reference),
    notes: strOrNull(r.notes),
    createdAt: strOrNull(r.created_at),
  }
}

function mapProfile(r: Row): Profile {
  return {
    id: String(r.id),
    username: String(r.username),
    displayName: String(r.display_name),
    role: r.role === 'owner' ? 'owner' : 'driver',
  }
}

function describeError(error: PostgrestError | { message?: string; code?: string } | null): string {
  if (!error) return 'Error desconocido.'
  const code = 'code' in error ? error.code : undefined
  const msg = error.message ?? ''
  if (code === '23505' || /duplicate key/i.test(msg)) {
    return 'Ya existe un registro con esa fecha de vigencia. Eliminá o editá el existente.'
  }
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return 'No tenés permiso para realizar ese cambio. Solo el dueño puede modificar datos.'
  }
  if (/JWT|not authenticated/i.test(msg)) {
    return 'Tu sesión expiró. Volvé a iniciar sesión.'
  }
  if (/Failed to fetch|fetch failed|NetworkError/i.test(msg)) {
    return 'No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.'
  }
  return msg || 'No se pudo completar la operación.'
}

function authMessage(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invalid login credentials')) return 'Usuario o contraseña incorrectos.'
  if (m.includes('email not confirmed')) return 'El usuario todavía no tiene el correo confirmado en Supabase.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Demasiados intentos. Esperá unos minutos e intentá de nuevo.'
  if (m.includes('failed to fetch')) return 'No se pudo conectar con Supabase. Revisá tu conexión.'
  return message || 'No se pudo iniciar sesión.'
}

const TABLE_NAMES = ['weeks', 'payments', 'uf_rates', 'interest_rates', 'contracts'] as const

export function createSupabaseRepository(opts: {
  url: string
  anonKey: string
  emailDomain: string
}): Repository {
  const sb: SupabaseClient = createClient(opts.url, opts.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'alquiler-vectra-auth',
    },
  })

  const emailFor = (username: string) => `${username.trim().toLowerCase()}@${opts.emailDomain}`

  async function getProfileById(userId: string): Promise<Profile | null> {
    const { data, error } = await sb
      .from('profiles')
      .select('id, username, display_name, role')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw new Error(describeError(error))
    return data ? mapProfile(data) : null
  }

  async function getCurrentProfile(): Promise<Profile | null> {
    const { data: sessionData, error: sessionError } = await sb.auth.getSession()
    if (sessionError) throw new Error(authMessage(sessionError.message))
    const user = sessionData.session?.user
    if (!user) return null
    const profile = await getProfileById(user.id)
    if (!profile) {
      await sb.auth.signOut()
      throw new Error('El usuario existe en Auth pero no tiene perfil asignado. Ejecutá scripts/provision-users.mjs.')
    }
    return profile
  }

  return {
    kind: 'supabase',
    getCurrentProfile,

    async signIn(username, password) {
      const cleanUser = username.trim().toLowerCase()
      if (!cleanUser || !password) throw new Error('Ingresá usuario y contraseña.')
      const { data, error } = await sb.auth.signInWithPassword({
        email: emailFor(cleanUser),
        password,
      })
      if (error) throw new Error(authMessage(error.message))
      if (!data.user) throw new Error('No se pudo iniciar sesión.')
      const profile = await getProfileById(data.user.id)
      if (!profile) {
        await sb.auth.signOut()
        throw new Error('El usuario no tiene un perfil configurado. Avisale al administrador.')
      }
      return profile
    },

    async signOut() {
      const { error } = await sb.auth.signOut()
      if (error) throw new Error(authMessage(error.message))
    },

    async fetchData() {
      const [contracts, uf, rates, weeks, payments] = await Promise.all([
        sb.from('contracts').select('*').limit(1),
        sb.from('uf_rates').select('*').order('effective_from', { ascending: true }),
        sb.from('interest_rates').select('*').order('effective_from', { ascending: true }),
        sb.from('weeks').select('*').order('week_no', { ascending: true }),
        sb.from('payments').select('*').order('payment_date', { ascending: true }).order('created_at', { ascending: true }),
      ])
      for (const res of [contracts, uf, rates, weeks, payments]) {
        if (res.error) throw new Error(describeError(res.error))
      }
      const contractRow = (contracts.data ?? [])[0]
      if (!contractRow) {
        throw new Error('La base no tiene contrato. Ejecutá supabase/02_seed.sql en el SQL Editor de Supabase.')
      }
      return {
        contract: mapContract(contractRow),
        ufRates: (uf.data ?? []).map(mapUf),
        interestRates: (rates.data ?? []).map(mapInterest),
        weeks: (weeks.data ?? []).map(mapWeek),
        payments: (payments.data ?? []).map(mapPayment),
      } satisfies RentalData
    },

    async updateWeek(id: string, patch: WeekPatch) {
      const payload: Row = {}
      if (patch.tolls !== undefined) payload.tolls = patch.tolls
      if (patch.extraCharges !== undefined) payload.extra_charges = patch.extraCharges
      if (patch.discounts !== undefined) payload.discounts = patch.discounts
      if (patch.notes !== undefined) payload.notes = patch.notes
      const { data, error } = await sb.from('weeks').update(payload).eq('id', id).select('id')
      if (error) throw new Error(describeError(error))
      if (!data || data.length === 0) throw new Error('No se pudo guardar la semana (¿sesión vencida o sin permisos?).')
    },

    async addPayment(input: PaymentInput) {
      const { error } = await sb.from('payments').insert({
        payment_date: input.paymentDate,
        amount: input.amount,
        method: input.method,
        reference: input.reference,
        notes: input.notes,
      })
      if (error) throw new Error(describeError(error))
    },

    async updatePayment(id: string, input: PaymentInput) {
      const { data, error } = await sb
        .from('payments')
        .update({
          payment_date: input.paymentDate,
          amount: input.amount,
          method: input.method,
          reference: input.reference,
          notes: input.notes,
        })
        .eq('id', id)
        .select('id')
      if (error) throw new Error(describeError(error))
      if (!data || data.length === 0) throw new Error('No se pudo guardar el pago (¿sesión vencida o sin permisos?).')
    },

    async deletePayment(id: string) {
      const { data, error } = await sb.from('payments').delete().eq('id', id).select('id')
      if (error) throw new Error(describeError(error))
      if (!data || data.length === 0) throw new Error('No se pudo eliminar el pago (¿sesión vencida o sin permisos?).')
    },

    async addUfRate(input: UfRateInput) {
      const { error } = await sb.from('uf_rates').insert({
        effective_from: input.effectiveFrom,
        value: input.value,
        note: input.note,
      })
      if (error) throw new Error(describeError(error))
    },

    async deleteUfRate(id: string) {
      const { data, error } = await sb.from('uf_rates').delete().eq('id', id).select('id')
      if (error) throw new Error(describeError(error))
      if (!data || data.length === 0) throw new Error('No se pudo eliminar la UF (¿sin permisos?).')
    },

    async addInterestRate(input: InterestRateInput) {
      const { error } = await sb.from('interest_rates').insert({
        effective_from: input.effectiveFrom,
        rate_percent: input.ratePercent,
        basis: input.basis,
        note: input.note,
      })
      if (error) throw new Error(describeError(error))
    },

    async deleteInterestRate(id: string) {
      const { data, error } = await sb.from('interest_rates').delete().eq('id', id).select('id')
      if (error) throw new Error(describeError(error))
      if (!data || data.length === 0) throw new Error('No se pudo eliminar la tasa (¿sin permisos?).')
    },

    async changePassword(currentPassword, nextPassword) {
      if (!currentPassword) throw new Error('Ingresá tu contraseña actual.')
      if (nextPassword.length < 8) throw new Error('La nueva contraseña debe tener al menos 8 caracteres.')
      const { data: sessionData } = await sb.auth.getSession()
      const email = sessionData.session?.user.email
      if (!email) throw new Error('Tu sesión no es válida. Volvé a iniciar sesión.')
      // Verificamos la contraseña actual volviendo a autenticar.
      const { error: verifyError } = await sb.auth.signInWithPassword({ email, password: currentPassword })
      if (verifyError) throw new Error('La contraseña actual no es correcta.')
      const { error } = await sb.auth.updateUser({ password: nextPassword })
      if (error) throw new Error(describeError(error))
    },

    subscribe(onChange) {
      const channel = sb.channel(`rental-changes-${Math.random().toString(36).slice(2)}`)
      for (const table of TABLE_NAMES) {
        channel.on('postgres_changes' as any, { event: '*', schema: 'public', table }, () => onChange())
      }
      channel.subscribe()
      return () => {
        void sb.removeChannel(channel)
      }
    },
  }
}
