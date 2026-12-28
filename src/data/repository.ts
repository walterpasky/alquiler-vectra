import type { InterestRate, Payment, Profile, RateBasis, RentalData, WeekRecord } from '../lib/types'

export interface PaymentInput {
  paymentDate: string
  amount: number
  method: string | null
  reference: string | null
  notes: string | null
}

export interface WeekPatch {
  tolls?: number
  extraCharges?: number
  discounts?: number
  notes?: string | null
}

export interface UfRateInput {
  effectiveFrom: string
  value: number
  note: string | null
}

export interface InterestRateInput {
  effectiveFrom: string
  ratePercent: number
  basis: RateBasis
  note: string | null
}

/** Operaciones de datos que consume la app. */
export interface Repository {
  readonly kind: 'supabase' | 'demo'
  getCurrentProfile(): Promise<Profile | null>
  signIn(username: string, password: string): Promise<Profile>
  signOut(): Promise<void>
  fetchData(): Promise<RentalData>

  updateWeek(id: string, patch: WeekPatch): Promise<void>
  addPayment(input: PaymentInput): Promise<void>
  updatePayment(id: string, input: PaymentInput): Promise<void>
  deletePayment(id: string): Promise<void>
  addUfRate(input: UfRateInput): Promise<void>
  deleteUfRate(id: string): Promise<void>
  addInterestRate(input: InterestRateInput): Promise<void>
  deleteInterestRate(id: string): Promise<void>

  changePassword(currentPassword: string, nextPassword: string): Promise<void>

  /** Avisa cuando cambian datos (realtime o modo demo). Devuelve la baja. */
  subscribe(onChange: () => void): () => void
}

export type { InterestRate, Payment, Profile, RentalData, WeekRecord }
