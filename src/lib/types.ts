/** Tipos del dominio (fechas ISO YYYY-MM-DD, montos en pesos). */

export type Role = 'owner' | 'driver'

export interface Profile {
  id: string
  username: string
  displayName: string
  role: Role
}

export interface Contract {
  id: string
  title: string
  startDate: string
  termMonths: number
  weeklyUfUnits: number
  debtFirstInstallment: number
  debtRegularInstallment: number
  debtRegularCount: number
  notes: string | null
}

export interface UfRate {
  id: string
  effectiveFrom: string
  value: number
  note: string | null
}

export type RateBasis = 'monthly' | 'annual'

export interface InterestRate {
  id: string
  effectiveFrom: string
  /** Tasa publicada, en porcentaje (ej.: 2.361 = 2,361 %). */
  ratePercent: number
  basis: RateBasis
  note: string | null
}

export interface WeekRecord {
  id: string
  weekNo: number
  startDate: string
  endDate: string
  debtInstallment: number
  tolls: number
  extraCharges: number
  discounts: number
  notes: string | null
  updatedAt?: string | null
}

export interface Payment {
  id: string
  paymentDate: string
  amount: number
  method: string | null
  reference: string | null
  notes: string | null
  createdAt?: string | null
}

export interface RentalData {
  contract: Contract
  ufRates: UfRate[]
  interestRates: InterestRate[]
  weeks: WeekRecord[]
  payments: Payment[]
}

export type WeekStatus =
  | 'pagada'
  | 'pagada_tarde'
  | 'parcial'
  | 'en_curso'
  | 'vencida'
  | 'pendiente'
  | 'sin_uf'

export interface Allocation {
  paymentId: string
  date: string
  interest: number
  principal: number
}

export interface WeekResult {
  id: string
  weekNo: number
  startDate: string
  endDate: string
  dueDate: string

  uf: number | null
  rent: number | null
  debtInstallment: number
  tolls: number
  extraCharges: number
  discounts: number
  /** Alquiler + cuota + peajes + cargos − descuentos. null si falta UF. */
  base: number | null
  notes: string | null

  /** Interés punitorio total devengado por esta semana (a la fecha de corte). */
  interest: number
  /** Total = base + interés. */
  total: number | null
  /** Pagos imputados (interés primero, luego capital) a esta semana. */
  applied: number
  principalOutstanding: number
  interestOutstanding: number
  /** Deuda pendiente de la semana = capital + interés sin pagar. */
  balance: number
  /** Saldo acumulado de todas las semanas hasta esta inclusive. */
  runningBalance: number

  paidOffDate: string | null
  /** true = pagada íntegramente en fecha; false = pagada tarde; null = no cancelada. */
  onTime: boolean | null
  status: WeekStatus
  /** Días de atraso (desde el vencimiento) a la fecha de corte o al pago total. */
  daysLate: number
  /** Vencida (aunque sea parcial) según la fecha de corte. */
  overdue: boolean
  missingUf: boolean
  allocations: Allocation[]
}

export type AlertSeverity = 'critical' | 'warning' | 'info' | 'success'

export interface ContractAlert {
  id: string
  severity: AlertSeverity
  title: string
  message: string
  clause?: string
}

export interface MonthlyRow {
  month: string
  due: number
  interest: number
  collected: number
}

export interface BehaviourRow {
  key: 'en_fecha' | 'tarde' | 'parcial' | 'sin_pago'
  count: number
  amount: number
}

export interface LedgerTotals {
  /** Base devengada de las semanas ya iniciadas. */
  billed: number
  /** Intereses devengados de las semanas ya iniciadas. */
  interest: number
  /** Pagos recibidos a la fecha de corte. */
  collected: number
  /** Saldo pendiente de semanas iniciadas (capital + interés). */
  outstanding: number
  /** Parte del saldo con vencimiento anterior a la fecha de corte. */
  overdue: number
  overduePrincipal: number
  overdueInterest: number
  /** Saldo pendiente de semanas futuras (capital conocido). */
  future: number
  /** outstanding + future */
  totalRemaining: number
  /** Cobrado / (devengado + intereses). Puede superar 1 si hay prepagos. */
  collectionRate: number
  weeksStarted: number
  weeksOnTime: number
  weeksPaid: number
  installmentsPaid: number
  installmentsTotal: number
  maxDaysLate: number
  unpaidInstallments: number
  unpaidPeriods: number
  missingUfWeeks: number
  nextMissingUfWeek: { weekNo: number; startDate: string } | null
  currentWeekNo: number | null
  nextWeekNo: number | null
  lastPaymentDate: string | null
  lastPaymentAmount: number | null
  /** Pagos aplicados por adelantado a semanas todavía no iniciadas. */
  appliedInAdvance: number
  /** Sobrante de pagos sin obligación conocida donde imputarse. */
  credit: number
}

export interface Ledger {
  asOf: string
  weeks: WeekResult[]
  totals: LedgerTotals
  alerts: ContractAlert[]
  monthly: MonthlyRow[]
  behaviour: BehaviourRow[]
}
