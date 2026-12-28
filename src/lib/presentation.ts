import { diffDays, formatMonthKey, formatShortDate } from './dates'
import { ufPeriodStart } from './engine'

export interface WeekDates {
  startDate: string
  endDate: string
}

/** "jue 26 nov – mié 2 dic 2026" */
export function weekRange(w: WeekDates): string {
  const sameYear = w.startDate.slice(0, 4) === w.endDate.slice(0, 4)
  if (sameYear) {
    return `${formatShortDate(w.startDate)} – ${formatShortDate(w.endDate, { year: true })}`
  }
  return `${formatShortDate(w.startDate, { year: true })} – ${formatShortDate(w.endDate, { year: true })}`
}

/** "vence en 4 días" / "venció hace 2 días" / "vence hoy" */
export function duePhrase(dueISO: string, asOf: string): string {
  const d = diffDays(dueISO, asOf)
  if (d === 0) return 'vence hoy'
  if (d > 0) return `vence en ${d} ${d === 1 ? 'día' : 'días'}`
  const late = -d
  return `venció hace ${late} ${late === 1 ? 'día' : 'días'}`
}

/** "nov–dic 2026" para el bimestre de UF que corresponde a una fecha. */
export function bimestreLabel(dateISO: string): string {
  const start = ufPeriodStart(dateISO)
  const year = Number(start.slice(0, 4))
  const month = Number(start.slice(5, 7))
  const a = formatMonthKey(`${year}-${String(month).padStart(2, '0')}`, { short: true }).split(' ')[0]
  const endMonth = month + 1
  const b = formatMonthKey(`${year}-${String(endMonth).padStart(2, '0')}`, { short: true }).split(' ')[0]
  return `${a}–${b} ${year}`
}

/** "noviembre–diciembre 2026" */
export function bimestreLabelLong(dateISO: string): string {
  const start = ufPeriodStart(dateISO)
  const year = Number(start.slice(0, 4))
  const month = Number(start.slice(5, 7))
  const a = formatMonthKey(`${year}-${String(month).padStart(2, '0')}`).split(' ')[0]
  const b = formatMonthKey(`${year}-${String(month + 1).padStart(2, '0')}`).split(' ')[0]
  return `${a}–${b} ${year}`
}

/** Fecha (1° de mes) de la próxima actualización bimestral de la UF después de asOf. */
export function nextUfBoundary(asOf: string): string {
  const year = Number(asOf.slice(0, 4))
  const month = Number(asOf.slice(5, 7))
  let nextMonth: number
  let nextYear = year
  if (month % 2 === 0) {
    nextMonth = month + 1
  } else {
    nextMonth = month + 2
  }
  if (nextMonth > 12) {
    nextMonth -= 12
    nextYear += 1
  }
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`
}

/** "2,361 %" → sin ceros innecesarios */
export function trimNumber(value: number, maxDecimals = 4): string {
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: maxDecimals }).format(value)
}
