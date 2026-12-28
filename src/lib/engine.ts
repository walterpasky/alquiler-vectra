import { addDays, diffDays, eachDayInclusive, formatShortDate, yearMonth } from './dates'
import { round2 } from './money'
import type {
  AlertSeverity,
  Allocation,
  BehaviourRow,
  Contract,
  ContractAlert,
  InterestRate,
  Ledger,
  LedgerTotals,
  MonthlyRow,
  Payment,
  RentalData,
  UfRate,
  WeekRecord,
  WeekResult,
  WeekStatus,
} from './types'

/** Debajo de medio centavo se considera cero. */
const EPS = 0.005

/** Tasa diaria punitoria = doble de la tasa publicada, según su base. */
export function dailyPunitiveRate(rate: InterestRate): number {
  const fraction = Number(rate.ratePercent) / 100
  const base = rate.basis === 'monthly' ? 30 : 365
  return (2 * fraction) / base
}

export function sortUfRates(rates: UfRate[]): UfRate[] {
  return [...rates].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
}

export function sortInterestRates(rates: InterestRate[]): InterestRate[] {
  return [...rates].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
}

/** Última tasa cuya vigencia comienza en o antes de la fecha. */
export function rateAt<T extends { effectiveFrom: string }>(sorted: T[], date: string): T | null {
  let found: T | null = null
  for (const r of sorted) {
    if (r.effectiveFrom <= date) found = r
    else break
  }
  return found
}

/**
 * Inicio del bimestre de actualización de la UF que rige para una fecha.
 * Agenda del contrato: 1/1 (ene–feb), 1/3 (mar–abr), 1/5, 1/7, 1/9, 1/11.
 * Un valor cargado rige solo para su bimestre: si el bimestre siguiente no tiene
 * valor nuevo cargado, la UF de esas semanas queda pendiente ("a confirmar").
 */
export function ufPeriodStart(date: string): string {
  const year = date.slice(0, 4)
  const month = Number(date.slice(5, 7))
  const startMonth = month % 2 === 1 ? month : month - 1
  return `${year}-${String(startMonth).padStart(2, '0')}-01`
}

export function ufAt(sorted: UfRate[], date: string): UfRate | null {
  const rate = rateAt(sorted, date)
  if (!rate) return null
  return rate.effectiveFrom >= ufPeriodStart(date) ? rate : null
}

export function interestRateAt(sorted: InterestRate[], date: string): InterestRate | null {
  return rateAt(sorted, date)
}

export interface WeekInputs {
  ufRate: UfRate | null
  rent: number | null
  base: number | null
}

/** Calcula alquiler y base de una semana (sin intereses). */
export function weekInputs(week: WeekRecord, contract: Contract, sortedUf: UfRate[]): WeekInputs {
  const ufRate = ufAt(sortedUf, week.startDate)
  if (!ufRate) return { ufRate: null, rent: null, base: null }
  const rent = round2(Number(contract.weeklyUfUnits) * Number(ufRate.value))
  const raw = rent + week.debtInstallment + week.tolls + week.extraCharges - week.discounts
  return { ufRate, rent, base: round2(Math.max(0, raw)) }
}

interface SimWeek {
  rec: WeekRecord
  ufRate: UfRate | null
  rent: number | null
  base: number | null
  principal: number
  interestAccrued: number
  totalInterest: number
  applied: number
  paidOffDate: string | null
  allocations: Allocation[]
}

function sortPayments(payments: Payment[]): Payment[] {
  return [...payments].sort(
    (a, b) =>
      a.paymentDate.localeCompare(b.paymentDate) ||
      (a.createdAt ?? '').localeCompare(b.createdAt ?? '') ||
      a.id.localeCompare(b.id),
  )
}

function monthsInRange(startISO: string, endISO: string): string[] {
  const out: string[] = []
  let y = Number(startISO.slice(0, 4))
  let m = Number(startISO.slice(5, 7))
  const endY = Number(endISO.slice(0, 4))
  const endM = Number(endISO.slice(5, 7))
  let guard = 0
  while ((y < endY || (y === endY && m <= endM)) && guard < 1200) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m++
    if (m > 12) {
      m = 1
      y++
    }
    guard++
  }
  return out
}

/**
 * Motor de cuenta corriente.
 *
 * Reglas:
 *  - Alquiler = weeklyUfUnits × UF vigente al jueves de inicio de la semana.
 *  - Base de la semana = alquiler + cuota del plan + peajes + otros cargos − descuentos.
 *  - Vencimiento: primer día de la semana (jueves). Sin recargo si se paga ese día.
 *  - Interés simple diario sobre el capital pendiente desde el día siguiente al vencimiento.
 *    Cada día usa la tasa cuya fecha de vigencia es la última ≤ ese día.
 *  - Los pagos se imputan en orden cronológico: primero intereses devengados, luego capital,
 *    empezando por la semana más antigua (FIFO). Se admite prepago de semanas futuras.
 *  - Un pago puede cubrir varias semanas. El sobrante queda como crédito a favor.
 */
export function computeLedger(data: RentalData, asOf: string): Ledger {
  const contract = data.contract
  const sortedUf = sortUfRates(data.ufRates)
  const sortedRates = sortInterestRates(data.interestRates)
  const weeks = [...data.weeks].sort((a, b) => a.weekNo - b.weekNo)
  const payments = sortPayments(data.payments.filter((p) => p.paymentDate <= asOf))

  const states: SimWeek[] = weeks.map((rec) => {
    const inp = weekInputs(rec, contract, sortedUf)
    return {
      rec,
      ufRate: inp.ufRate,
      rent: inp.rent,
      base: inp.base,
      principal: inp.base ?? 0,
      interestAccrued: 0,
      totalInterest: 0,
      applied: 0,
      paidOffDate: null,
      allocations: [],
    }
  })

  // Las semanas de base cero se consideran canceladas en su fecha de inicio.
  for (const st of states) {
    if (st.base !== null && st.base <= EPS) {
      st.principal = 0
      st.paidOffDate = st.rec.startDate
    }
  }

  const paymentsByDay = new Map<string, Payment[]>()
  for (const p of payments) {
    const day = p.paymentDate < contract.startDate ? contract.startDate : p.paymentDate
    const list = paymentsByDay.get(day) ?? []
    list.push(p)
    paymentsByDay.set(day, list)
  }

  let credit = 0

  if (asOf >= contract.startDate) {
    const days = eachDayInclusive(contract.startDate, asOf)
    for (const day of days) {
      const rate = interestRateAt(sortedRates, day)
      const daily = rate ? dailyPunitiveRate(rate) : 0

      if (daily > 0) {
        for (const st of states) {
          if (st.principal > EPS && day > st.rec.startDate) {
            const add = st.principal * daily
            st.interestAccrued += add
            st.totalInterest += add
          }
        }
      }

      const todays = paymentsByDay.get(day)
      if (!todays) continue

      for (const p of todays) {
        let remaining = Number(p.amount)
        for (const st of states) {
          if (remaining <= 1e-9) break
          if (st.interestAccrued > EPS) {
            const payInt = Math.min(st.interestAccrued, remaining)
            st.interestAccrued -= payInt
            st.applied += payInt
            remaining -= payInt
            st.allocations.push({ paymentId: p.id, date: p.paymentDate, interest: payInt, principal: 0 })
          }
          if (remaining > 1e-9 && st.principal > EPS) {
            const payPrin = Math.min(st.principal, remaining)
            st.principal -= payPrin
            st.applied += payPrin
            remaining -= payPrin
            st.allocations.push({ paymentId: p.id, date: p.paymentDate, interest: 0, principal: payPrin })
          }
          if (
            st.base !== null &&
            st.principal <= EPS &&
            st.interestAccrued <= EPS &&
            st.paidOffDate === null
          ) {
            st.principal = 0
            st.interestAccrued = 0
            st.paidOffDate = day
          }
        }
        if (remaining > EPS) credit += remaining
      }
    }
  }

  // Saldos mínimos: se limpian residuos de punto flotante.
  for (const st of states) {
    if (st.principal <= EPS) st.principal = 0
    if (st.interestAccrued <= EPS) st.interestAccrued = 0
  }

  let running = 0
  const results: WeekResult[] = states.map((st) => {
    const fullyPaid = st.base !== null && st.principal <= EPS && st.interestAccrued <= EPS
    const balance = round2(st.principal + st.interestAccrued)
    let onTime: boolean | null = null
    if (fullyPaid) {
      onTime = (st.paidOffDate ?? st.rec.startDate) <= st.rec.startDate
    }
    const daysLate = fullyPaid
      ? Math.max(0, diffDays(st.paidOffDate ?? st.rec.startDate, st.rec.startDate))
      : st.base !== null
        ? Math.max(0, diffDays(asOf, st.rec.startDate))
        : 0
    const overdue = st.base !== null && balance > EPS && asOf > st.rec.startDate

    let status: WeekStatus
    if (st.base === null) status = 'sin_uf'
    else if (fullyPaid) status = onTime ? 'pagada' : 'pagada_tarde'
    else if (st.applied > EPS) status = 'parcial'
    else if (asOf > st.rec.endDate) status = 'vencida'
    else if (asOf >= st.rec.startDate) status = 'en_curso'
    else status = 'pendiente'

    if (st.rec.startDate <= asOf) running += balance

    // Se fusionan asignaciones del mismo pago (interés + capital) para la UI.
    const merged = new Map<string, Allocation>()
    for (const a of st.allocations) {
      const cur = merged.get(a.paymentId)
      if (cur) {
        cur.interest += a.interest
        cur.principal += a.principal
      } else {
        merged.set(a.paymentId, { ...a })
      }
    }

    return {
      id: st.rec.id,
      weekNo: st.rec.weekNo,
      startDate: st.rec.startDate,
      endDate: st.rec.endDate,
      dueDate: st.rec.startDate,
      uf: st.ufRate ? Number(st.ufRate.value) : null,
      rent: st.rent,
      debtInstallment: round2(st.rec.debtInstallment),
      tolls: round2(st.rec.tolls),
      extraCharges: round2(st.rec.extraCharges),
      discounts: round2(st.rec.discounts),
      notes: st.rec.notes ?? null,
      base: st.base === null ? null : round2(st.base),
      interest: round2(st.totalInterest),
      total: st.base === null ? null : round2(st.base + st.totalInterest),
      applied: round2(st.applied),
      principalOutstanding: round2(st.principal),
      interestOutstanding: round2(st.interestAccrued),
      balance,
      runningBalance: round2(running),
      paidOffDate: st.paidOffDate,
      onTime,
      status,
      daysLate,
      overdue,
      missingUf: st.base === null,
      allocations: [...merged.values()].map((a) => ({
        ...a,
        interest: round2(a.interest),
        principal: round2(a.principal),
      })),
    }
  })

  const started = results.filter((w) => w.startDate <= asOf)
  const startedKnown = started.filter((w) => w.base !== null)
  const overdueWeeks = startedKnown.filter((w) => w.overdue)
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)

  const billed = round2(sum(startedKnown.map((w) => w.base ?? 0)))
  const interest = round2(sum(startedKnown.map((w) => w.interest)))
  const collected = round2(sum(payments.map((p) => Number(p.amount))))
  const outstanding = round2(sum(startedKnown.map((w) => w.balance)))
  const overdue = round2(sum(overdueWeeks.map((w) => w.balance)))
  const overduePrincipal = round2(sum(overdueWeeks.map((w) => w.principalOutstanding)))
  const overdueInterest = round2(sum(overdueWeeks.map((w) => w.interestOutstanding)))
  const futureWeeks = results.filter((w) => w.startDate > asOf && w.base !== null)
  const future = round2(sum(futureWeeks.map((w) => w.balance)))
  const appliedInAdvance = round2(sum(futureWeeks.map((w) => w.applied)))

  const installments = results.filter((w) => w.debtInstallment > 0)
  const installmentsPaid = startedKnown.filter((w) => w.debtInstallment > 0 && w.balance <= EPS).length
  const unpaidInstallments = results.filter(
    (w) => w.debtInstallment > 0 && w.balance > EPS && asOf > w.startDate,
  ).length
  const unpaidPeriods = results.filter(
    (w) => w.balance > EPS && w.base !== null && asOf > w.endDate,
  ).length
  const missing = results.filter((w) => w.missingUf)
  const nextMissing = missing.length ? missing[0] : null

  const current = results.find((w) => w.startDate <= asOf && asOf <= w.endDate) ?? null
  const nextUnpaid = results.find((w) => w.base !== null && w.balance > EPS && w.startDate >= asOf) ?? null
  const lastPayment = payments.length ? payments[payments.length - 1] : null

  const totals: LedgerTotals = {
    billed,
    interest,
    collected,
    outstanding,
    overdue,
    overduePrincipal,
    overdueInterest,
    future,
    totalRemaining: round2(outstanding + future),
    collectionRate: billed + interest > 0 ? collected / (billed + interest) : 0,
    weeksStarted: started.length,
    weeksOnTime: startedKnown.filter((w) => w.onTime === true).length,
    weeksPaid: startedKnown.filter((w) => w.onTime !== null && w.balance <= EPS).length,
    installmentsPaid,
    installmentsTotal: installments.length,
    maxDaysLate: overdueWeeks.reduce((m, w) => Math.max(m, w.daysLate), 0),
    unpaidInstallments,
    unpaidPeriods,
    missingUfWeeks: missing.length,
    nextMissingUfWeek: nextMissing ? { weekNo: nextMissing.weekNo, startDate: nextMissing.startDate } : null,
    currentWeekNo: current ? current.weekNo : null,
    nextWeekNo: nextUnpaid ? nextUnpaid.weekNo : null,
    lastPaymentDate: lastPayment ? lastPayment.paymentDate : null,
    lastPaymentAmount: lastPayment ? round2(Number(lastPayment.amount)) : null,
    appliedInAdvance,
    credit: round2(credit),
  }

  // Serie mensual para el panel de análisis.
  const monthKeys = monthsInRange(
    contract.startDate < asOf ? contract.startDate : asOf,
    asOf,
  )
  const monthly: MonthlyRow[] = monthKeys.map((month) => {
    const mWeeks = startedKnown.filter((w) => yearMonth(w.startDate) === month)
    const mPayments = payments.filter((p) => yearMonth(p.paymentDate) === month)
    return {
      month,
      due: round2(sum(mWeeks.map((w) => w.base ?? 0))),
      interest: round2(sum(mWeeks.map((w) => w.interest))),
      collected: round2(sum(mPayments.map((p) => Number(p.amount)))),
    }
  })

  const behaviourKeys: BehaviourRow['key'][] = ['en_fecha', 'tarde', 'parcial', 'sin_pago']
  const behaviour: BehaviourRow[] = behaviourKeys.map((key) => {
    const matching = startedKnown.filter((w) => {
      if (key === 'en_fecha') return w.onTime === true
      if (key === 'tarde') return w.onTime === false
      if (key === 'parcial') return w.onTime === null && w.applied > EPS
      return w.onTime === null && w.applied <= EPS
    })
    return { key, count: matching.length, amount: round2(sum(matching.map((w) => w.base ?? 0))) }
  })

  const alerts = buildAlerts({ results, totals, rates: sortedRates, asOf })

  return { asOf, weeks: results, totals, alerts, monthly, behaviour }
}

interface AlertArgs {
  results: WeekResult[]
  totals: LedgerTotals
  rates: InterestRate[]
  asOf: string
}

export function buildAlerts({ results, totals, rates, asOf }: AlertArgs): ContractAlert[] {
  const alerts: ContractAlert[] = []
  const overdueWeeks = results.filter((w) => w.overdue)
  const push = (severity: AlertSeverity, id: string, title: string, message: string, clause?: string) =>
    alerts.push({ severity, id, title, message, clause })

  if (totals.missingUfWeeks > 0 && totals.nextMissingUfWeek) {
    const m = totals.nextMissingUfWeek
    const started = m.startDate <= asOf
    push(
      started ? 'warning' : 'info',
      'uf-faltante',
      started ? 'Falta la UF de una semana iniciada' : 'Próximo valor de UF pendiente de carga',
      started
        ? `La semana ${m.weekNo} (desde ${formatShortDate(m.startDate)}) no tiene un valor de UF cargado; su alquiler todavía no se puede calcular.`
        : `Cargá la Unidad Fija vigente para la semana ${m.weekNo} (desde ${formatShortDate(m.startDate)}). Hasta entonces el alquiler de esas semanas queda como "a confirmar".`,
    )
  }

  if (totals.weeksStarted > 0) {
    if (overdueWeeks.length === 0) {
      push(
        'success',
        'sin-mora',
        'Contrato al día',
        'No hay obligaciones vencidas sin pagar. No se está devengando interés punitorio.',
      )
    } else {
      const max = totals.maxDaysLate
      const oldest = overdueWeeks.reduce((a, b) => (a.startDate <= b.startDate ? a : b))
      const baseMsg = `La semana ${oldest.weekNo} está impaga desde el ${formatShortDate(oldest.startDate)}: ${max} ${max === 1 ? 'día' : 'días'} de atraso. El saldo vencido devenga el interés punitorio de la cláusula sexta.`

      if (max > 14) {
        push(
          'critical',
          'resolucion',
          'Facultad de resolver el contrato',
          `${baseMsg} El atraso supera los 14 días corridos: el locador puede dar por resuelto el contrato.`,
          'Cláusula 6 · Cláusula 14',
        )
      } else if (max > 7) {
        push(
          'warning',
          'suspension',
          'Facultad de suspender el uso del vehículo',
          `${baseMsg} El atraso supera los 7 días corridos: el locador puede suspender el uso y reclamar la restitución.`,
          'Cláusula 6',
        )
      } else {
        push(
          'warning',
          'mora',
          `Mora activa: ${max} ${max === 1 ? 'día' : 'días'}`,
          baseMsg,
          'Cláusula 6',
        )
      }

      if (totals.unpaidInstallments >= 2) {
        push(
          'critical',
          'caducidad',
          'Caducidad de plazos: la totalidad del saldo es exigible',
          `Hay ${totals.unpaidInstallments} cuotas del plan de deuda vencidas sin pagar. La falta de pago de dos cuotas consecutivas o alternadas hace exigible de inmediato todo el saldo, con intereses desde cada vencimiento.`,
          'Cláusula 9',
        )
      }

      if (totals.unpaidPeriods >= 2) {
        push(
          'critical',
          'periodos-impagos',
          'Causal de resolución por dos períodos impagos',
          `Hay ${totals.unpaidPeriods} períodos semanales cerrados sin pago. La falta de pago de dos períodos consecutivos o alternados habilita al locador a resolver el contrato.`,
          'Cláusula 14',
        )
      }
    }
  }

  const latestRate = rateAt(rates, asOf)
  if (!latestRate) {
    push(
      'warning',
      'tasa-faltante',
      'No hay tasa de mora cargada',
      'Sin una tasa vigente no se puede calcular el interés punitorio. Cargala en Tarifas.',
    )
  } else if (overdueWeeks.length > 0) {
    const age = diffDays(asOf, latestRate.effectiveFrom)
    if (age > 31) {
      push(
        'info',
        'tasa-revisar',
        'Revisar la tasa de mora vigente',
        `La última tasa cargada rige desde el ${formatShortDate(latestRate.effectiveFrom)} (hace ${age} días). Si cambió la tasa del Banco Nación, cargá la nueva con su fecha de vigencia.`,
      )
    }
  }

  return alerts
}

/** Atajo para fechas de vencimiento (inicio de semana). */
export function dueDate(week: { startDate: string }): string {
  return week.startDate
}

export function firstDayAfter(iso: string): string {
  return addDays(iso, 1)
}
