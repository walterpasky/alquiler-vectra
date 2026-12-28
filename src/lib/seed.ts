import { addDays } from './dates'
import type { Contract, InterestRate, Payment, Profile, RentalData, UfRate, WeekRecord } from './types'

/**
 * Datos iniciales del contrato del Chevrolet Vectra GLS 2.0 dominio KLN989.
 * Fuente: contrato v3 del 26/11/2026 + hoja "AlquilerContrato" de la planilla
 * "Autos 2024" (descargada el 26/12/2026), semanas 1 a 5.
 */

export const CONTRACT_ID = 'c0000000-0000-4000-8000-000000000001'
export const SEASON_WEEKS = 52

export const CONTRACT_SEED: Contract = {
  id: CONTRACT_ID,
  title: 'Chevrolet Vectra GLS 2.0 · KLN989',
  startDate: '2026-11-26',
  termMonths: 12,
  weeklyUfUnits: 110,
  debtFirstInstallment: 193468,
  debtRegularInstallment: 150000,
  debtRegularCount: 26,
  notes: 'Contrato de locación de automotor y reconocimiento de deuda del 26/11/2026. Locador: Javier Walter Pascual. Locatario: Jonathan Ezequiel Torrel. Titular: Emmanuel Damian Pascual.',
}

export const UF_SEED: UfRate[] = [
  {
    id: 'b0000000-0000-4000-8000-000000000001',
    effectiveFrom: '2026-11-01',
    value: 2340,
    note: 'Valor de referencia del contrato: 110 UF = $257.400 por semana.',
  },
]

export const INTEREST_SEED: InterestRate[] = [
  {
    id: 'e0000000-0000-4000-8000-000000000001',
    effectiveFrom: '2026-11-26',
    ratePercent: 2.361,
    basis: 'monthly',
    note: 'Tasa BcoC tomada de la planilla AlquilerContrato (2,361 % mensual).',
  },
]

/** Semanas 1–5 de la planilla: peajes cargados (la cuota y la UF salen del contrato). */
export const INITIAL_TOLLS: Record<number, number> = {
  1: 0,
  2: 22365,
  3: 10487,
  4: 18491,
  5: 11682,
}

/** Pagos de las semanas 1–5 según la planilla AlquilerContrato. */
export const INITIAL_PAYMENTS: Array<{ paymentDate: string; amount: number }> = [
  { paymentDate: '2026-11-26', amount: 450868 },
  { paymentDate: '2026-12-02', amount: 429765 },
  { paymentDate: '2026-12-09', amount: 417887 },
  { paymentDate: '2026-12-17', amount: 425891 },
  { paymentDate: '2026-12-24', amount: 419082 },
]

export function buildSeedWeeks(): WeekRecord[] {
  const out: WeekRecord[] = []
  for (let i = 0; i < SEASON_WEEKS; i++) {
    const weekNo = i + 1
    const startDate = addDays(CONTRACT_SEED.startDate, i * 7)
    const endDate = addDays(startDate, 6)
    let debtInstallment = 0
    if (weekNo === 1) debtInstallment = CONTRACT_SEED.debtFirstInstallment
    else if (weekNo <= 1 + CONTRACT_SEED.debtRegularCount) debtInstallment = CONTRACT_SEED.debtRegularInstallment
    out.push({
      id: `a0000000-0000-4000-8000-${String(weekNo).padStart(12, '0')}`,
      weekNo,
      startDate,
      endDate,
      debtInstallment,
      tolls: INITIAL_TOLLS[weekNo] ?? 0,
      extraCharges: 0,
      discounts: 0,
      notes: null,
    })
  }
  return out
}

export function buildSeedPayments(): Payment[] {
  return INITIAL_PAYMENTS.map((p, i) => ({
    id: `d0000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    paymentDate: p.paymentDate,
    amount: p.amount,
    method: null,
    reference: null,
    notes: 'Importe y fecha según planilla AlquilerContrato (semanas 1–5).',
    createdAt: `${p.paymentDate}T12:00:00.000Z`,
  }))
}

export function buildSeedData(): RentalData {
  return {
    contract: { ...CONTRACT_SEED },
    ufRates: UF_SEED.map((r) => ({ ...r })),
    interestRates: INTEREST_SEED.map((r) => ({ ...r })),
    weeks: buildSeedWeeks(),
    payments: buildSeedPayments(),
  }
}

/** Usuarios del modo demostración (sin Supabase). */
export const DEMO_USERS: Array<{ profile: Profile; password: string }> = [
  {
    profile: { id: 'u-owner', username: 'walter', displayName: 'Walter Pascual', role: 'owner' },
    password: 'demo',
  },
  {
    profile: { id: 'u-driver', username: 'jonathan', displayName: 'Jonathan Torrel', role: 'driver' },
    password: 'demo',
  },
]
