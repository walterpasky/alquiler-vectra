/** Utilidades de dinero y números en formato argentino. */

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000
}

const ARS_0 = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
})

const ARS_2 = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Formato moneda: sin centavos si es entero, con centavos si hacen falta. */
export function formatARS(value: number | null | undefined, opts: { cents?: boolean } = {}): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const rounded = round2(value)
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005
  if (opts.cents) return ARS_2.format(rounded)
  return isWhole ? ARS_0.format(Math.round(rounded)) : ARS_2.format(rounded)
}

/** Número sin símbolo, con separadores argentinos; para inputs u oraciones. */
export function formatNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value)
}

export function formatUF(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `$ ${formatNumber(value, 2)}`
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—'
  return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: decimals, minimumFractionDigits: decimals }).format(value * 100)} %`
}

/**
 * Parsea montos escritos por humanos.
 * Acepta "257.400", "$ 257.400,50", "257400.50", "150000".
 */
export function parseAmount(input: string): number {
  let s = (input ?? '').trim().replace(/\s/g, '').replace(/\$/g, '').replace(/_/g, '')
  if (s === '') return NaN
  if (s.startsWith('-')) {
    return -parseAmount(s.slice(1))
  }
  const hasComma = s.includes(',')
  const hasDot = s.includes('.')
  if (hasComma && hasDot) {
    // El último signo es el decimal: 1.234.567,89
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.')
    } else {
      s = s.replace(/,/g, '')
    }
  } else if (hasComma) {
    s = s.replace(',', '.')
  } else if (hasDot) {
    const groups = s.split('.')
    // "257.400" o "1.234.567" → separadores de miles
    if (groups.length > 2 || (groups[1] && groups[1].length === 3)) {
      s = groups.join('')
    }
  }
  // Validar que solo queden dígitos y un punto decimal
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN
  const n = Number(s)
  return Number.isFinite(n) ? n : NaN
}

/** Para input type=number: número → string sin separadores. */
export function toAmountInput(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return ''
  return String(round2(value)).replace('.', ',')
}

/** Diferencia porcentual segura. */
export function ratio(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0
}

/** Recorta a [0, 1] para anchos de barras. */
export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}
