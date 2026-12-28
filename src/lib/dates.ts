/**
 * Fechas "solo día" en formato ISO (YYYY-MM-DD).
 * Todo se calcula en UTC para evitar corrimientos por zona horaria.
 * "Hoy" se obtiene en la zona de Argentina (sin horario de verano).
 */

export const AR_TZ = 'America/Argentina/Buenos_Aires'

export function todayISO(now: Date = new Date(), timeZone: string = AR_TZ): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

export function toISO(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isISO(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = parseISO(value)
  return !Number.isNaN(d.getTime()) && toISO(d) === value
}

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso)
  d.setUTCDate(d.getUTCDate() + days)
  return toISO(d)
}

/** Cantidad de días de `to` menos `from` (to − from). */
export function diffDays(to: string, from: string): number {
  return Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 86_400_000)
}

export function maxISO(a: string, b: string): string {
  return a >= b ? a : b
}

export function minISO(a: string, b: string): string {
  return a <= b ? a : b
}

export function yearMonth(iso: string): string {
  return iso.slice(0, 7)
}

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const DAY_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function parts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return { y, m, d, dow: date.getUTCDay() }
}

/** "jueves 26 de noviembre de 2026" */
export function formatLongDate(iso: string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  const { y, m, d, dow } = parts(iso)
  const wd = opts.weekday === false ? '' : `${DAY_NAMES[dow]} `
  const year = opts.year === false ? '' : ` de ${y}`
  return `${wd}${d} de ${MONTH_NAMES[m - 1]}${year}`
}

/** "jue 26 nov" */
export function formatShortDate(iso: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  const { y, m, d, dow } = parts(iso)
  const wd = opts.weekday === false ? '' : `${DAY_SHORT[dow]} `
  const year = opts.year ? ` ${y}` : ''
  return `${wd}${d} ${MONTH_SHORT[m - 1]}${year}`
}

/** "26/11/2026" */
export function formatNumericDate(iso: string): string {
  const { y, m, d } = parts(iso)
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

/** "diciembre 2026" (para claves YYYY-MM). */
export function formatMonthKey(monthKey: string, opts: { short?: boolean } = {}): string {
  const [y, m] = monthKey.split('-').map(Number)
  const name = opts.short ? MONTH_SHORT[m - 1] : MONTH_NAMES[m - 1]
  return `${name} ${y}`
}

export function weekdayName(iso: string, short = false): string {
  const { dow } = parts(iso)
  return short ? DAY_SHORT[dow] : DAY_NAMES[dow]
}

/** Devuelve las fechas ISO entre dos extremos inclusive. */
export function eachDayInclusive(from: string, to: string): string[] {
  const out: string[] = []
  if (from > to) return out
  let cur = from
  let guard = 0
  while (cur <= to && guard < 5000) {
    out.push(cur)
    cur = addDays(cur, 1)
    guard++
  }
  return out
}

/** Semanas (jueves a miércoles) del contrato a partir de la fecha de inicio. */
export function buildWeekDates(startISO: string, count: number): { week_no: number; start_date: string; end_date: string }[] {
  const out = []
  for (let i = 0; i < count; i++) {
    const start = addDays(startISO, i * 7)
    out.push({ week_no: i + 1, start_date: start, end_date: addDays(start, 6) })
  }
  return out
}

/** La fecha de inicio del período de mora: el día siguiente al vencimiento (para mostrar). */
export function firstLateDay(iso: string): string {
  return addDays(iso, 1)
}

/** ¿La fecha cae en el mismo mes calendario? */
export function sameMonth(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}
