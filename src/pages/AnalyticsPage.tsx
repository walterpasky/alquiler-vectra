import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Card, EmptyState, PageHeader, ProgressBar, cx } from '../components/ui'
import { formatLongDate, formatMonthKey } from '../lib/dates'
import { formatARS, formatPercent, clamp01 } from '../lib/money'
import type { BehaviourRow } from '../lib/types'
import { useApp } from '../state/AppContext'

const BEHAVIOUR_META: Record<
  BehaviourRow['key'],
  { label: string; description: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }
> = {
  en_fecha: {
    label: 'En fecha',
    description: 'Pagadas antes o el mismo día del vencimiento.',
    tone: 'success',
  },
  tarde: {
    label: 'Con mora',
    description: 'Pagadas después del vencimiento, con interés.',
    tone: 'neutral',
  },
  parcial: {
    label: 'Parcial',
    description: 'Con algún pago imputado, pero sin cancelar.',
    tone: 'warning',
  },
  sin_pago: {
    label: 'Sin pago',
    description: 'Semanas iniciadas sin ningún pago imputado.',
    tone: 'danger',
  },
}

export function AnalyticsPage() {
  const { ledger, data, asOf } = useApp()
  if (!ledger || !data) return null

  const t = ledger.totals
  const monthly = ledger.monthly
  const maxMonthly = Math.max(1, ...monthly.flatMap((m) => [m.due, m.collected]))
  const contract = data.contract
  const debtTotal =
    Number(contract.debtFirstInstallment) + Number(contract.debtRegularInstallment) * Number(contract.debtRegularCount)
  const startedKnown = ledger.behaviour.reduce((acc, b) => acc + b.count, 0)
  const paidCount = ledger.behaviour
    .filter((b) => b.key === 'en_fecha' || b.key === 'tarde')
    .reduce((acc, b) => acc + b.count, 0)

  const kpis = [
    {
      label: 'Devengado',
      value: formatARS(t.billed),
      note: `${t.weeksStarted} ${t.weeksStarted === 1 ? 'semana iniciada' : 'semanas iniciadas'} · capital`,
    },
    { label: 'Cobrado', value: formatARS(t.collected), note: `${data.payments.length} pagos registrados` },
    { label: 'Intereses', value: formatARS(t.interest), note: 'punitorios devengados a hoy' },
    {
      label: 'Saldo pendiente',
      value: formatARS(t.outstanding),
      note: t.overdue > 0.005 ? `de los cuales vencidos: ${formatARS(t.overdue)}` : 'sin obligaciones vencidas',
    },
    {
      label: 'Cumplimiento',
      value: formatPercent(t.collectionRate),
      note: 'cobrado sobre devengado + intereses',
    },
  ]

  return (
    <>
      <PageHeader
        eyebrow="EVOLUCIÓN DEL CONTRATO"
        title="Análisis de cobranzas"
        subtitle={`Devengado, cobrado y comportamiento de pago al ${formatLongDate(asOf, { weekday: false })}.`}
      />

      <div className="kpi-grid">
        {kpis.map((k) => (
          <Card key={k.label} className="kpi-card">
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{k.value}</div>
            <div className="kpi-note">{k.note}</div>
          </Card>
        ))}
      </div>

      <Card className="panel monthly-card">
        <div className="panel-head">
          <div>
            <div className="card-kicker">MES A MES</div>
            <h3>Devengado y cobrado</h3>
          </div>
          <div className="chart-legend" aria-hidden="true">
            <span>
              <i className="legend-dot legend-due" /> Devengado
            </span>
            <span>
              <i className="legend-dot legend-collected" /> Cobrado
            </span>
          </div>
        </div>

        {monthly.length === 0 ? (
          <EmptyState title="Todavía no hay meses devengados">Los importes aparecen cuando comienza la primera semana.</EmptyState>
        ) : (
          <>
            <div className="chart-scroll">
              <div className="chart-bars" role="img" aria-label="Gráfico de barras de devengado y cobrado por mes">
                {monthly.map((m) => {
                  const duePct = (m.due / maxMonthly) * 100
                  const collectedPct = (m.collected / maxMonthly) * 100
                  return (
                    <div
                      className="chart-col"
                      key={m.month}
                      title={`${formatMonthKey(m.month)} — Devengado: ${formatARS(m.due)} · Cobrado: ${formatARS(m.collected)}`}
                    >
                      <div className="chart-bar-area">
                        <div
                          className="chart-bar chart-bar-due"
                          style={{ height: `${m.due > 0.005 ? Math.max(2, duePct) : 0}%` }}
                        />
                        <div
                          className="chart-bar chart-bar-collected"
                          style={{ height: `${m.collected > 0.005 ? Math.max(2, collectedPct) : 0}%` }}
                        />
                      </div>
                      <span className="chart-label">{formatMonthKey(m.month, { short: true })}</span>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="table-scroll">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Mes</th>
                    <th className="num">Devengado</th>
                    <th className="num">Intereses</th>
                    <th className="num">Cobrado</th>
                    <th className="num">Cumplimiento</th>
                  </tr>
                </thead>
                <tbody>
                  {monthly.map((m) => {
                    const base = m.due + m.interest
                    return (
                      <tr key={m.month}>
                        <td>{formatMonthKey(m.month)}</td>
                        <td className="num">{formatARS(m.due)}</td>
                        <td className="num">{formatARS(m.interest)}</td>
                        <td className="num strong">{formatARS(m.collected)}</td>
                        <td className="num">{base > 0.005 ? formatPercent(m.collected / base) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="panel-footnote">
              El devengado se agrupa por mes de inicio de la semana; lo cobrado, por mes de fecha de pago. Por eso un
              mes puede cobrar pagos de semanas anteriores.
            </p>
          </>
        )}
      </Card>

      <div className="overview-grid">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <div className="card-kicker">SEMANAS INICIADAS</div>
              <h3>Comportamiento de pago</h3>
            </div>
            <span className="panel-simple-stat">{paidCount} de {startedKnown} canceladas</span>
          </div>

          <div className="behaviour-grid">
            {ledger.behaviour.map((b) => {
              const meta = BEHAVIOUR_META[b.key]
              return (
                <div className={cx('behaviour-card', `behaviour-${meta.tone}`)} key={b.key}>
                  <div className="behaviour-top">
                    <span className="behaviour-dot" aria-hidden="true" />
                    <span className="behaviour-label">{meta.label}</span>
                    <strong>{b.count}</strong>
                  </div>
                  <div className="behaviour-amount">{formatARS(b.amount)}</div>
                  <ProgressBar
                    value={startedKnown ? b.count / startedKnown : 0}
                    tone={meta.tone}
                    label={`${meta.label}: ${b.count} semanas`}
                  />
                  <p>{meta.description}</p>
                </div>
              )
            })}
          </div>
        </Card>

        <Card className="panel debt-card">
          <div className="panel-head">
            <div>
              <div className="card-kicker">CLÁUSULA NOVENA</div>
              <h3>Plan de deuda reconocida</h3>
            </div>
          </div>
          <div className="debt-amount">{formatARS(debtTotal)}</div>
          <p className="debt-sub">
            1 cuota de {formatARS(contract.debtFirstInstallment)} + {contract.debtRegularCount} cuotas semanales de{' '}
            {formatARS(contract.debtRegularInstallment)}.
          </p>

          <div className="debt-progress-head">
            <span>Cuotas canceladas</span>
            <strong>
              {t.installmentsPaid} / {t.installmentsTotal}
            </strong>
          </div>
          <ProgressBar
            value={t.installmentsTotal ? t.installmentsPaid / t.installmentsTotal : 0}
            tone="lime"
            label="Cuotas del plan de deuda canceladas"
          />
          <div className="debt-remaining">
            Restan <strong>{Math.max(0, t.installmentsTotal - t.installmentsPaid)}</strong> cuotas. Cada una viaja
            incluida en su semana correspondiente.
          </div>

          <p className="panel-footnote">
            Si se atrasan dos cuotas consecutivas o alternadas, la totalidad del saldo se hace exigible con intereses
            desde cada vencimiento (caducidad de plazos).
          </p>
          <Link to="/semanas" className="text-link">
            Ver semanas y cuotas <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </Card>
      </div>

      <p className="overview-footnote">
        Los indicadores son una vista derivada del mismo libro de cuenta corriente de la app: no se guardan por
        separado ni pueden quedar desactualizados.
      </p>
    </>
  )
}
