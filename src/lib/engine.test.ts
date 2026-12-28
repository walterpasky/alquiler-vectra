import { describe, expect, it } from 'vitest'
import { computeLedger, dailyPunitiveRate } from './engine'
import { buildSeedData } from './seed'
import { addDays, diffDays, formatLongDate, parseISO, todayISO } from './dates'
import { formatARS, parseAmount } from './money'

const D = (n: number) => 2 * (2.361 / 100) / 30 // tasa diaria punitoria de la planilla (mensual 2,361 %)

describe('fechas y montos', () => {
  it('calcula diferencias de días y suma fechas sin corrimiento', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(diffDays('2026-12-27', '2026-12-24')).toBe(3)
    expect(diffDays('2027-01-07', '2026-12-31')).toBe(7)
    expect(formatLongDate('2026-11-26')).toBe('jueves 26 de noviembre de 2026')
    expect(parseISO('2026-11-26').getUTCDay()).toBe(4)
  })

  it('obtiene el día de Argentina aunque en UTC ya sea otro día', () => {
    const d = new Date('2027-01-01T02:30:00Z') // 23:30 del 31/12 en Buenos Aires
    expect(todayISO(d)).toBe('2026-12-31')
  })

  it('parsea montos argentinos y valida basura', () => {
    expect(parseAmount('257.400')).toBe(257400)
    expect(parseAmount('$ 257.400,50')).toBe(257400.5)
    expect(parseAmount('150000')).toBe(150000)
    expect(parseAmount('257400.50')).toBe(257400.5)
    expect(Number.isNaN(parseAmount('abc'))).toBe(true)
    expect(formatARS(257400)).toContain('257.400')
  })
})

describe('motor de cuenta corriente — datos iniciales', () => {
  it('reproduce las semanas 1–5 de AlquilerContrato al 26/12/2026', () => {
    const ledger = computeLedger(buildSeedData(), '2026-12-26')
    expect(ledger.weeks).toHaveLength(52)
    expect(ledger.weeks[0].startDate).toBe('2026-11-26')
    expect(ledger.weeks[0].endDate).toBe('2026-12-02')
    expect(ledger.weeks[51].startDate).toBe('2027-11-18')
    expect(ledger.weeks[51].endDate).toBe('2027-11-24')

    const w1 = ledger.weeks[0]
    expect(w1.uf).toBe(2340)
    expect(w1.rent).toBe(257400)
    expect(w1.debtInstallment).toBe(193468)
    expect(w1.base).toBe(450868)
    expect(w1.interest).toBe(0)
    expect(w1.applied).toBe(450868)
    expect(w1.balance).toBe(0)
    expect(w1.onTime).toBe(true)
    expect(w1.status).toBe('pagada')

    const esperadas = [
      { base: 429765, applied: 429765, debt: 150000, tolls: 22365 },
      { base: 417887, applied: 417887, debt: 150000, tolls: 10487 },
      { base: 425891, applied: 425891, debt: 150000, tolls: 18491 },
      { base: 419082, applied: 419082, debt: 150000, tolls: 11682 },
    ]
    esperadas.forEach((e, i) => {
      const w = ledger.weeks[i + 1]
      expect(w.base).toBe(e.base)
      expect(w.applied).toBe(e.applied)
      expect(w.debtInstallment).toBe(e.debt)
      expect(w.tolls).toBe(e.tolls)
      expect(w.interest).toBe(0)
      expect(w.balance).toBe(0)
      expect(w.onTime).toBe(true)
      expect(w.paidOffDate).toBe(['2026-11-26', '2026-12-02', '2026-12-09', '2026-12-17', '2026-12-24'][i + 1])
    })

    expect(ledger.totals.billed).toBe(2143493)
    expect(ledger.totals.collected).toBe(2143493)
    expect(ledger.totals.interest).toBe(0)
    expect(ledger.totals.outstanding).toBe(0)
    expect(ledger.totals.overdue).toBe(0)
    expect(ledger.totals.weeksOnTime).toBe(5)
    expect(ledger.totals.weeksStarted).toBe(5)
    expect(ledger.totals.installmentsPaid).toBe(5)
    expect(ledger.totals.installmentsTotal).toBe(27)
    expect(ledger.totals.currentWeekNo).toBe(5)
    expect(ledger.totals.nextWeekNo).toBe(6)
    expect(ledger.totals.missingUfWeeks).toBe(46)
    expect(ledger.totals.nextMissingUfWeek).toEqual({ weekNo: 7, startDate: '2027-01-07' })
    expect(ledger.weeks[5].base).toBe(407400)
    expect(ledger.weeks[5].status).toBe('pendiente')
    expect(ledger.weeks[6].status).toBe('sin_uf')
    expect(ledger.alerts.some((a) => a.id === 'sin-mora')).toBe(true)
    expect(ledger.alerts.some((a) => a.id === 'uf-faltante')).toBe(true)
  })

  it('una UF nueva rige desde la primera semana cuyo jueves cae en o después de su vigencia', () => {
    const data = buildSeedData()
    data.ufRates.push({
      id: 'uf-2027',
      effectiveFrom: '2027-01-01',
      value: 2500,
      note: null,
    })
    const l = computeLedger(data, '2026-12-27')
    expect(l.weeks[5].uf).toBe(2340) // semana 6 empieza el 31/12/2026
    expect(l.weeks[5].rent).toBe(257400)
    expect(l.weeks[6].uf).toBe(2500) // semana 7 empieza el 07/01/2027
    expect(l.weeks[6].rent).toBe(275000)
    expect(l.weeks[6].base).toBe(425000)
    expect(l.weeks[13].rent).toBe(275000) // semana 14: 25/02/2027, aún ene–feb
    expect(l.totals.missingUfWeeks).toBe(38) // desde la semana 15 (04/03/2027, mar–abr)
    expect(l.totals.nextMissingUfWeek).toEqual({ weekNo: 15, startDate: '2027-03-04' })
  })

  it('sin pago de la semana 5 al 27/12 devenga interés por 3 días', () => {
    const data = buildSeedData()
    data.payments = data.payments.slice(0, 4)
    const l = computeLedger(data, '2026-12-27')
    const w5 = l.weeks[4]
    const esperado = Math.round(419082 * D(0) * 3 * 100) / 100
    expect(w5.status).toBe('en_curso')
    expect(w5.overdue).toBe(true)
    expect(w5.onTime).toBeNull()
    expect(w5.daysLate).toBe(3)
    expect(w5.principalOutstanding).toBe(419082)
    expect(w5.interestOutstanding).toBeCloseTo(esperado, 2)
    expect(w5.interest).toBeCloseTo(esperado, 2)
    expect(w5.balance).toBeCloseTo(419082 + esperado, 2)
    expect(w5.total).toBeCloseTo(419082 + esperado, 2)
    expect(l.totals.maxDaysLate).toBe(3)
    expect(l.totals.overdue).toBeCloseTo(419082 + esperado, 2)
    expect(l.totals.unpaidInstallments).toBe(1)
    expect(l.totals.unpaidPeriods).toBe(0) // el período todavía no terminó
    expect(l.alerts.find((a) => a.id === 'mora')).toBeTruthy()
    expect(l.alerts.find((a) => a.id === 'suspension')).toBeFalsy()
  })

  it('imputa un pago grande primero a la semana más antigua y permite prepagar', () => {
    const data = buildSeedData()
    data.payments = [
      data.payments[0],
      {
        id: 'pago-grande',
        paymentDate: '2026-12-01',
        amount: 1000000,
        method: 'Transferencia',
        reference: null,
        notes: null,
        createdAt: '2026-12-01T12:00:00Z',
      },
    ]
    const l = computeLedger(data, '2026-12-01')
    const [, w2, w3, w4] = l.weeks
    expect(w2.applied).toBe(429765)
    expect(w2.balance).toBe(0)
    expect(w2.onTime).toBe(true)
    expect(w2.paidOffDate).toBe('2026-12-01')
    expect(w3.applied).toBe(417887)
    expect(w3.balance).toBe(0)
    expect(w3.onTime).toBe(true)
    expect(w4.applied).toBe(152348)
    expect(w4.principalOutstanding).toBe(273543)
    expect(w4.balance).toBe(273543)
    expect(w4.status).toBe('parcial')
    expect(l.totals.appliedInAdvance).toBe(1000000)
    expect(l.totals.collected).toBe(1450868)
    expect(l.totals.credit).toBe(0)
  })

  it('marca caducidad de la deuda con 2 cuotas impagas y luego causal de resolución', () => {
    const data = buildSeedData()
    data.payments = data.payments.slice(0, 2)
    const l = computeLedger(data, '2026-12-19')
    expect(l.totals.unpaidInstallments).toBe(2)
    expect(l.totals.unpaidPeriods).toBe(1)
    expect(l.totals.maxDaysLate).toBe(9)
    expect(l.alerts.some((a) => a.id === 'caducidad')).toBe(true)
    expect(l.alerts.some((a) => a.id === 'suspension')).toBe(true)
    expect(l.alerts.some((a) => a.id === 'periodos-impagos')).toBe(false)

    const l2 = computeLedger(data, '2026-12-24')
    expect(l2.totals.unpaidPeriods).toBe(2)
    expect(l2.alerts.some((a) => a.id === 'periodos-impagos')).toBe(true)

    const l3 = computeLedger(data, '2027-01-04')
    expect(l3.totals.maxDaysLate).toBeGreaterThan(14)
    expect(l3.alerts.some((a) => a.id === 'resolucion')).toBe(true)
  })

  it('aplica cada tasa según su fecha de vigencia', () => {
    const data = buildSeedData()
    data.payments = data.payments.slice(0, 4)
    data.interestRates.push({
      id: 'tasa-nueva',
      effectiveFrom: '2026-12-26',
      ratePercent: 3,
      basis: 'monthly',
      note: null,
    })
    const l = computeLedger(data, '2026-12-27')
    const oldDaily = 2 * (2.361 / 100) / 30
    const newDaily = 2 * (3 / 100) / 30
    // Días 25/12 (tasa vieja), 26/12 y 27/12 (tasa nueva)
    const esperado = Math.round(419082 * (oldDaily + newDaily * 2) * 100) / 100
    expect(l.weeks[4].interest).toBeCloseTo(esperado, 2)
  })

  it('calcula la tasa anual con base 365 y la mensual con base 30', () => {
    expect(dailyPunitiveRate({ id: 'a', effectiveFrom: '2026-01-01', ratePercent: 23.61, basis: 'annual', note: null })).toBeCloseTo(
      (2 * 0.2361) / 365,
      10,
    )
    expect(dailyPunitiveRate({ id: 'm', effectiveFrom: '2026-01-01', ratePercent: 2.361, basis: 'monthly', note: null })).toBeCloseTo(
      (2 * 0.02361) / 30,
      10,
    )
  })

  it('un pago posterior al vencimiento cancela interés y deja la semana como pagada tarde', () => {
    const data = buildSeedData()
    data.payments = data.payments.slice(0, 4)
    // Paga el 27/12 el capital + 3 días de interés
    const interes = Math.round(419082 * D(0) * 3 * 100) / 100
    data.payments.push({
      id: 'pago-tarde',
      paymentDate: '2026-12-27',
      amount: Math.round((419082 + interes) * 100) / 100,
      method: null,
      reference: null,
      notes: null,
      createdAt: '2026-12-27T12:00:00Z',
    })
    const l = computeLedger(data, '2026-12-28')
    const w5 = l.weeks[4]
    expect(w5.balance).toBeLessThanOrEqual(0.005)
    expect(w5.onTime).toBe(false)
    expect(w5.status).toBe('pagada_tarde')
    expect(w5.paidOffDate).toBe('2026-12-27')
    expect(w5.daysLate).toBe(3)
    expect(w5.interest).toBeCloseTo(interes, 1)
    expect(l.totals.weeksOnTime).toBe(4)
    expect(l.totals.overdue).toBe(0)
    expect(l.alerts.some((a) => a.id === 'sin-mora')).toBe(true)
  })

  it('el pago puede dejar un sobrante como crédito a favor', () => {
    const data = buildSeedData()
    data.ufRates = [data.ufRates[0]] // sólo semanas 1 a 6 tienen alquiler calculable
    data.payments = [
      ...data.payments,
      {
        id: 'pago-enorme',
        paymentDate: '2026-12-26',
        amount: 50000000,
        method: null,
        reference: null,
        notes: null,
        createdAt: '2026-12-26T12:00:00Z',
      },
    ]
    const l = computeLedger(data, '2026-12-26')
    expect(l.weeks.every((w) => w.base === null || w.balance === 0)).toBe(true)
    expect(l.totals.credit).toBeGreaterThan(40000000)
  })
})
