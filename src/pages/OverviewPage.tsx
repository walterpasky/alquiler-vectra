import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  Wallet,
} from 'lucide-react'
import { AlertList, StatusPill } from '../components/feedback'
import { PaymentDialog } from '../components/PaymentDialog'
import { Button, Card, PageHeader, ProgressBar } from '../components/ui'
import {
  formatLongDate,
  formatMonthKey,
  formatNumericDate,
  formatShortDate,
  yearMonth,
} from '../lib/dates'
import { formatARS, formatPercent, clamp01 } from '../lib/money'
import { bimestreLabel, duePhrase, trimNumber, weekRange } from '../lib/presentation'
import type { Payment } from '../lib/types'
import { useApp } from '../state/AppContext'

function PaymentDateBlock({ date }: { date: string }) {
  const day = date.split('-')[2]
  const monthShort = formatMonthKey(yearMonth(date), { short: true }).split(' ')[0]
  return (
    <div className="pay-date" aria-hidden="true">
      <strong>{day}</strong>
      <span>{monthShort}</span>
    </div>
  )
}

export function OverviewPage() {
  const { profile, data, ledger, asOf, loadingData, refresh, toast } = useApp()
  const [paymentOpen, setPaymentOpen] = useState(false)

  const sortedPayments = useMemo<Payment[]>(() => {
    if (!data) return []
    return [...data.payments].sort(
      (a, b) =>
        b.paymentDate.localeCompare(a.paymentDate) ||
        (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
    )
  }, [data])

  if (!profile || !ledger || !data) return null

  const isOwner = profile.role === 'owner'
  const t = ledger.totals
  const firstName = profile.displayName.split(/\s+/)[0]
  const currentWeek =
    ledger.weeks.find((w) => w.startDate <= asOf && asOf <= w.endDate) ?? null
  const nextPending = ledger.weeks.find((w) => w.base !== null && w.balance > 0.005) ?? null
  const nextMissing =
    ledger.weeks.find((w) => w.missingUf && w.startDate >= asOf) ?? null
  const lastPayment = sortedPayments[0] ?? null
  const onTrack = t.overdue <= 0.005
  const recentPayments = sortedPayments.slice(0, 3)
  const currentIsPaid = currentWeek ? currentWeek.balance <= 0.005 : false

  async function handleRefresh() {
    try {
      await refresh()
      toast('success', 'Datos actualizados.')
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'No se pudieron actualizar los datos.')
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={`${formatLongDate(asOf)} · ${t.currentWeekNo ? `SEMANA ${t.currentWeekNo} DE ${ledger.weeks.length}` : 'FUERA DEL PERÍODO'}`}
        title={`Hola, ${firstName}.`}
        subtitle="Este es el estado del contrato del Vectra KLN989, al día de hoy."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => void handleRefresh()} disabled={loadingData}>
              <RefreshCw size={15} className={loadingData ? 'spin' : undefined} aria-hidden="true" />
              <span>Actualizar</span>
            </Button>
            {isOwner ? (
              <Button onClick={() => setPaymentOpen(true)}>
                <Wallet size={16} aria-hidden="true" />
                Registrar pago
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={onTrack ? 'hero' : 'hero hero-due'}>
        <div className="hero-main">
          <div className="hero-label">Saldo pendiente</div>
          <div className="hero-amount">{formatARS(t.outstanding)}</div>
          <div className={`hero-chip ${onTrack ? 'hero-chip-ok' : 'hero-chip-warn'}`}>
            {onTrack ? (
              <CheckCircle2 size={15} aria-hidden="true" />
            ) : (
              <AlertTriangle size={15} aria-hidden="true" />
            )}
            {onTrack
              ? 'Al día'
              : t.maxDaysLate > 0
                ? `En mora · ${t.maxDaysLate} ${t.maxDaysLate === 1 ? 'día' : 'días'}`
                : 'Saldo pendiente'}
          </div>
          <p className="hero-note">
            {onTrack
              ? lastPayment
                ? `Sin obligaciones vencidas. Último pago: ${formatShortDate(lastPayment.paymentDate)} por ${formatARS(lastPayment.amount)}.`
                : 'Sin obligaciones vencidas.'
              : `Hay ${formatARS(t.overdue)} vencidos. El interés punitorio se devenga todos los días.`}
          </p>
          <div className="hero-stats">
            <div>
              <span>Devengado</span>
              <strong>{formatARS(t.billed)}</strong>
            </div>
            <div>
              <span>Cobrado</span>
              <strong>{formatARS(t.collected)}</strong>
            </div>
            <div>
              <span>Intereses</span>
              <strong>{formatARS(t.interest)}</strong>
            </div>
          </div>
          {t.appliedInAdvance > 0.005 ? (
            <div className="hero-advance">
              Pagado por adelantado: {formatARS(t.appliedInAdvance)} ya aplicado a semanas futuras.
            </div>
          ) : null}
          {t.credit > 0.005 ? (
            <div className="hero-advance">Saldo a favor: {formatARS(t.credit)}.</div>
          ) : null}
        </div>

        <div className="hero-aside">
          <div className="hero-aside-label">Próximo vencimiento</div>
          {nextPending ? (
            <>
              <div className="hero-due-week">Semana {nextPending.weekNo}</div>
              <div className="hero-due-date">
                {formatShortDate(nextPending.startDate, { year: true })} ·{' '}
                {duePhrase(nextPending.startDate, asOf)}
              </div>
              <div className="hero-due-amount">{formatARS(nextPending.balance)}</div>
              {isOwner ? (
                <button type="button" className="hero-cta" onClick={() => setPaymentOpen(true)}>
                  Registrar pago <ArrowRight size={16} aria-hidden="true" />
                </button>
              ) : (
                <Link className="hero-cta" to={`/semanas/${nextPending.weekNo}`}>
                  Ver semana <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </>
          ) : nextMissing ? (
            <>
              <div className="hero-due-week">Semana {nextMissing.weekNo}</div>
              <div className="hero-due-date">
                {formatShortDate(nextMissing.startDate, { year: true })} ·{' '}
                {duePhrase(nextMissing.startDate, asOf)}
              </div>
              <div className="hero-due-amount">A confirmar</div>
              <p className="hero-aside-hint">
                Falta cargar la UF de {bimestreLabel(nextMissing.startDate)} para calcular el alquiler.
              </p>
              {isOwner ? (
                <Link className="hero-cta" to="/tarifas">
                  Cargar UF <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <Link className="hero-cta" to={`/semanas/${nextMissing.weekNo}`}>
                  Ver semana <ArrowRight size={16} aria-hidden="true" />
                </Link>
              )}
            </>
          ) : (
            <p className="hero-aside-empty">No hay saldos pendientes por ahora.</p>
          )}
        </div>
      </Card>

      <div className="stat-grid">
        <Card className="stat-card">
          <div className="stat-label">Semanas en fecha</div>
          <div className="stat-value">
            {t.weeksOnTime}
            <span>/{t.weeksStarted}</span>
          </div>
          <div className="stat-caption">pagadas antes o el día del vencimiento</div>
          <ProgressBar value={t.weeksStarted ? t.weeksOnTime / t.weeksStarted : 0} label="Semanas pagadas en fecha" />
        </Card>
        <Card className="stat-card">
          <div className="stat-label">Cuotas del plan</div>
          <div className="stat-value">
            {t.installmentsPaid}
            <span>/{t.installmentsTotal}</span>
          </div>
          <div className="stat-caption">cuotas de deuda canceladas</div>
          <ProgressBar
            value={t.installmentsTotal ? t.installmentsPaid / t.installmentsTotal : 0}
            label="Cuotas del plan pagadas"
          />
        </Card>
        <Card className="stat-card">
          <div className="stat-label">Cumplimiento</div>
          <div className="stat-value">{formatPercent(t.collectionRate)}</div>
          <div className="stat-caption">cobrado sobre lo devengado</div>
          <ProgressBar value={clamp01(t.collectionRate)} label="Porcentaje de cumplimiento" />
        </Card>
        <Card className="stat-card">
          <div className="stat-label">Último pago</div>
          <div className="stat-value stat-value-sm">
            {lastPayment ? formatARS(lastPayment.amount) : '—'}
          </div>
          <div className="stat-caption">
            {lastPayment
              ? `${formatNumericDate(lastPayment.paymentDate)}${lastPayment.method ? ` · ${lastPayment.method}` : ''}`
              : 'Todavía no hay pagos registrados'}
          </div>
        </Card>
      </div>

      <AlertList alerts={ledger.alerts} />

      <div className="overview-grid">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <div className="card-kicker">
                {currentWeek ? 'SEMANA EN CURSO' : 'PRÓXIMA SEMANA'}
              </div>
              <h3>{currentWeek ? `Semana ${currentWeek.weekNo}` : 'Sin semana en curso'}</h3>
              {currentWeek ? <p className="panel-sub">{weekRange(currentWeek)}</p> : null}
            </div>
            {currentWeek ? <StatusPill week={currentWeek} /> : null}
          </div>

          {currentWeek ? (
            <>
              <div className="panel-progress-row">
                <span>Pagado</span>
                <strong>
                  {formatARS(currentWeek.applied)}{' '}
                  <small>de {formatARS(currentWeek.total)}</small>
                </strong>
              </div>
              <ProgressBar
                value={currentWeek.total ? currentWeek.applied / currentWeek.total : 0}
                tone={currentIsPaid ? 'success' : currentWeek.overdue ? 'warning' : 'info'}
                label={`Pagado de la semana ${currentWeek.weekNo}`}
              />
              <div className="panel-split">
                <div>
                  <span>Saldo</span>
                  <strong>{formatARS(currentWeek.balance)}</strong>
                </div>
                <div>
                  <span>Vencimiento</span>
                  <strong>{formatShortDate(currentWeek.startDate)}</strong>
                </div>
                <div>
                  <span>Interés</span>
                  <strong>{formatARS(currentWeek.interest)}</strong>
                </div>
              </div>
              <Link to={`/semanas/${currentWeek.weekNo}`} className="text-link">
                Ver detalle de la semana <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </>
          ) : (
            <p className="panel-sub">
              Hoy no cae dentro de una semana del contrato. Podés consultar el listado completo en Semanas.
            </p>
          )}
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <div className="card-kicker">MOVIMIENTOS</div>
              <h3>Últimos pagos</h3>
            </div>
            <Link to="/pagos" className="text-link">
              Ver todos <ChevronRight size={15} aria-hidden="true" />
            </Link>
          </div>

          {recentPayments.length > 0 ? (
            <ul className="recent-payments">
              {recentPayments.map((p) => (
                <li key={p.id}>
                  <PaymentDateBlock date={p.paymentDate} />
                  <div className="recent-pay-copy">
                    <strong>{formatARS(p.amount)}</strong>
                    <span>
                      {p.method ?? 'Pago registrado'}
                      {p.reference ? ` · ${p.reference}` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel-sub">Todavía no hay pagos registrados.</p>
          )}
        </Card>
      </div>

      <p className="overview-footnote">
        Los importes se calculan con la UF vigente al jueves de cada semana y la tasa de mora vigente a la fecha.
        {isOwner ? ' Solo vos podés modificar los datos.' : ' Tu usuario es de solo lectura.'}
      </p>

      {isOwner ? (
        <PaymentDialog
          open={paymentOpen}
          onClose={() => setPaymentOpen(false)}
          presetAmount={nextPending?.balance ?? null}
        />
      ) : null}
    </>
  )
}
