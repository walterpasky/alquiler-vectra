import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CreditCard,
  Info,
  PencilLine,
  Plus,
  Save,
  Wallet,
} from 'lucide-react'
import { AlertList, StatusPill } from '../components/feedback'
import { PaymentDialog } from '../components/PaymentDialog'
import {
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Field,
  PageHeader,
  ProgressBar,
  TextArea,
  TextInput,
} from '../components/ui'
import { getRepository } from '../data'
import {
  formatLongDate,
  formatNumericDate,
  formatShortDate,
  diffDays,
} from '../lib/dates'
import { dailyPunitiveRate, interestRateAt, sortInterestRates } from '../lib/engine'
import { formatARS, formatPercent, parseAmount, toAmountInput } from '../lib/money'
import { duePhrase, trimNumber, weekRange } from '../lib/presentation'
import type { Ledger, RentalData, WeekResult } from '../lib/types'
import { useApp } from '../state/AppContext'

function emptyToZero(text: string): number {
  if (text.trim() === '') return 0
  return parseAmount(text)
}

function statusCopy(
  week: WeekResult,
  asOf: string,
): { title: string; body: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' } {
  if (week.status === 'pagada') {
    return {
      title: 'Pagada en fecha',
      body: `Se canceló el ${formatNumericDate(week.paidOffDate ?? week.startDate)}, en fecha. No generó intereses.`,
      tone: 'success',
    }
  }
  if (week.status === 'pagada_tarde') {
    return {
      title: 'Pagada con mora',
      body: `Se canceló el ${formatNumericDate(week.paidOffDate ?? '')} con ${week.daysLate} ${week.daysLate === 1 ? 'día' : 'días'} de atraso. El total incluye el interés punitorio.`,
      tone: 'warning',
    }
  }
  if (week.status === 'parcial') {
    return {
      title: 'Pago parcial',
      body: `Se imputaron ${formatARS(week.applied)} y quedan ${formatARS(week.balance)} pendientes. El interés sigue corriendo sobre el capital adeudado.`,
      tone: week.overdue ? 'danger' : 'warning',
    }
  }
  if (week.status === 'en_curso') {
    return {
      title: 'Semana en curso',
      body: week.overdue
        ? `El vencimiento fue el ${formatShortDate(week.startDate)}: lleva ${week.daysLate} ${week.daysLate === 1 ? 'día' : 'días'} de mora y el interés se devenga por día.`
        : `La semana está en curso y todavía no tiene pagos. Vence el ${formatShortDate(week.startDate)}.`,
      tone: week.overdue ? 'warning' : 'info',
    }
  }
  if (week.status === 'vencida') {
    return {
      title: 'Semana vencida sin pago',
      body: `Venció el ${formatShortDate(week.startDate)} y lleva ${week.daysLate} ${week.daysLate === 1 ? 'día' : 'días'} de atraso. El interés se devenga todos los días sobre el capital.`,
      tone: 'danger',
    }
  }
  if (week.status === 'pendiente') {
    return {
      title: 'Todavía no vence',
      body: `Vence el ${formatLongDate(week.startDate)} (${duePhrase(week.startDate, asOf).replace(/^vence /, '')}). El pago puede adelantarse: se imputa igual a esta semana.`,
      tone: 'neutral',
    }
  }
  return {
    title: 'Falta el valor de la UF',
    body: `No se puede calcular el alquiler hasta cargar la UF del bimestre. La cuota del plan y los peajes sí quedan registrados.`,
    tone: 'neutral',
  }
}

function WeekDetail({ week }: { week: WeekResult }) {
  const { profile, data, ledger, asOf, refresh, toast } = useApp()
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [tolls, setTolls] = useState(toAmountInput(week.tolls))
  const [extra, setExtra] = useState(toAmountInput(week.extraCharges))
  const [discounts, setDiscounts] = useState(toAmountInput(week.discounts))
  const [notes, setNotes] = useState(week.notes ?? '')
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setTolls(toAmountInput(week.tolls))
    setExtra(toAmountInput(week.extraCharges))
    setDiscounts(toAmountInput(week.discounts))
    setNotes(week.notes ?? '')
    setFormError(null)
  }, [week.id, week.tolls, week.extraCharges, week.discounts, week.notes])

  if (!profile || !data || !ledger) return null
  const isOwner = profile.role === 'owner'
  const canPay = isOwner

  const prevWeek = ledger.weeks.find((w) => w.weekNo === week.weekNo - 1) ?? null
  const nextWeek = ledger.weeks.find((w) => w.weekNo === week.weekNo + 1) ?? null

  const latestRate = interestRateAt(sortInterestRates(data.interestRates), asOf)
  const daily = latestRate ? dailyPunitiveRate(latestRate) : 0
  const copy = statusCopy(week, asOf)
  const has = week.base !== null
  const progress = week.total && week.total > 0 ? week.applied / week.total : 0
  const paymentsById = new Map(data.payments.map((p) => [p.id, p]))

  const dirty =
    emptyToZero(tolls) !== week.tolls ||
    emptyToZero(extra) !== week.extraCharges ||
    emptyToZero(discounts) !== week.discounts ||
    (notes.trim() || null) !== (week.notes ?? null)

  async function saveWeek(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const tollsN = emptyToZero(tolls)
    const extraN = emptyToZero(extra)
    const discN = emptyToZero(discounts)
    for (const [label, value] of [
      ['Peajes', tollsN],
      ['Otros cargos', extraN],
      ['Descuentos', discN],
    ] as const) {
      if (!Number.isFinite(value) || value < 0) {
        setFormError(`${label}: ingresá un monto válido, mayor o igual a cero.`)
        return
      }
    }
    setSaving(true)
    try {
      const repo = getRepository()
      await repo.updateWeek(week.id, {
        tolls: Math.round(tollsN * 100) / 100,
        extraCharges: Math.round(extraN * 100) / 100,
        discounts: Math.round(discN * 100) / 100,
        notes: notes.trim() || null,
      })
      await refresh()
      toast('success', `Semana ${week.weekNo} actualizada.`)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la semana.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="detail-top">
        <Link to="/semanas" className="back-link">
          <ArrowLeft size={16} aria-hidden="true" /> Semanas
        </Link>
      </div>

      <PageHeader
        eyebrow={`SEMANA ${week.weekNo} DE ${ledger.weeks.length}`}
        title={
          <span className="title-with-pill">
            Semana {week.weekNo} <StatusPill week={week} />
          </span>
        }
        subtitle={`${weekRange(week)} · vence ${formatLongDate(week.startDate)}`}
        actions={
          canPay ? (
            <Button onClick={() => setPaymentOpen(true)}>
              <Wallet size={16} aria-hidden="true" />
              Registrar pago
            </Button>
          ) : null
        }
      />

      <div className="detail-grid">
        <div className="detail-main">
          <Card className="panel breakdown-card">
            <div className="panel-head">
              <div>
                <div className="card-kicker">CÓMO SE ARMA EL TOTAL</div>
                <h3>Desglose de la semana</h3>
              </div>
              {has ? <div className="breakdown-uf">{week.uf} UF</div> : null}
            </div>

            <dl className="breakdown">
              <div className="breakdown-row">
                <dt>
                  <span>Alquiler</span>
                  <small>
                    {has
                      ? `${trimNumber(Number(data.contract.weeklyUfUnits), 2)} UF × ${formatARS(week.uf)}`
                      : `Falta cargar la UF de ${week.startDate.slice(0, 7)}`}
                  </small>
                </dt>
                <dd>
                  {has ? (
                    formatARS(week.rent)
                  ) : isOwner ? (
                    <Link to="/tarifas" className="inline-link">
                      Cargar UF
                    </Link>
                  ) : (
                    'A confirmar'
                  )}
                </dd>
              </div>

              {week.debtInstallment > 0 ? (
                <div className="breakdown-row">
                  <dt>
                    <span>Cuota del plan de deuda</span>
                    <small>
                      Cuota {week.weekNo} de {ledger.totals.installmentsTotal}
                      {week.weekNo === 1 ? ' · primera cuota' : ''}
                    </small>
                  </dt>
                  <dd>{formatARS(week.debtInstallment)}</dd>
                </div>
              ) : null}

              <div className="breakdown-row">
                <dt>
                  <span>Peajes</span>
                  <small>Telepeaje / gastos de la semana</small>
                </dt>
                <dd>{formatARS(week.tolls)}</dd>
              </div>

              {week.extraCharges > 0 ? (
                <div className="breakdown-row">
                  <dt>
                    <span>Otros cargos</span>
                    <small>Gastos a cargo del locatario</small>
                  </dt>
                  <dd>+ {formatARS(week.extraCharges)}</dd>
                </div>
              ) : null}

              {week.discounts > 0 ? (
                <div className="breakdown-row breakdown-credit">
                  <dt>
                    <span>Descuentos</span>
                    <small>Inmovilización u otros acuerdos</small>
                  </dt>
                  <dd>− {formatARS(week.discounts)}</dd>
                </div>
              ) : null}

              <div className="breakdown-sep" />

              <div className="breakdown-row breakdown-interest">
                <dt>
                  <span>Interés punitorio</span>
                  <small>
                    {week.interest > 0.005
                      ? `${week.daysLate} ${week.daysLate === 1 ? 'día' : 'días'} de mora · ${formatARS(week.interest)}`
                      : 'Sin intereses: la semana no tuvo mora'}
                  </small>
                </dt>
                <dd>{has ? formatARS(week.interest) : '—'}</dd>
              </div>
            </dl>

            <div className="breakdown-total">
              <div>
                <span>Total de la semana</span>
                {has ? (
                  <small>
                    {week.weekNo === 1 ? 'Alquiler + primera cuota' : 'Alquiler + cuota + cargos − descuentos + interés'}
                  </small>
                ) : (
                  <small>Se completa al cargar la UF del bimestre</small>
                )}
              </div>
              <strong>{has ? formatARS(week.total) : 'A confirmar'}</strong>
            </div>

            <div className="totals-strip">
              <div>
                <span>Total</span>
                <strong>{has ? formatARS(week.total) : '—'}</strong>
              </div>
              <div>
                <span>Pagado</span>
                <strong>{formatARS(week.applied)}</strong>
              </div>
              <div className={week.balance > 0.005 ? 'totals-due' : 'totals-ok'}>
                <span>Saldo</span>
                <strong>{has ? formatARS(week.balance) : '—'}</strong>
              </div>
            </div>

            {has ? (
              <ProgressBar
                value={progress}
                tone={week.balance <= 0.005 ? 'success' : week.overdue ? 'warning' : 'info'}
                label={`Progreso de pago de la semana ${week.weekNo}`}
              />
            ) : null}
          </Card>

          <Card className="panel">
            <div className="panel-head">
              <div>
                <div className="card-kicker">IMPUTACIÓN</div>
                <h3>Pagos aplicados a esta semana</h3>
              </div>
            </div>
            {week.allocations.length === 0 ? (
              <EmptyState title="Todavía no hay pagos aplicados">
                Cuando se registre un pago, se imputa primero a la semana pendiente más antigua: interés y luego capital.
              </EmptyState>
            ) : (
              <ul className="alloc-list">
                {week.allocations.map((a) => {
                  const p = paymentsById.get(a.paymentId)
                  return (
                    <li key={a.paymentId}>
                      <div className="alloc-icon" aria-hidden="true">
                        <CreditCard size={18} />
                      </div>
                      <div className="alloc-main">
                        <strong>Pago del {formatNumericDate(a.date)}</strong>
                        <span>
                          {[p?.method, p?.reference].filter(Boolean).join(' · ') || 'Pago registrado'}
                          {p ? ` · total ${formatARS(p.amount)}` : ''}
                        </span>
                      </div>
                      <div className="alloc-amount">
                        <strong>{formatARS(a.interest + a.principal)}</strong>
                        <span>
                          {a.interest > 0.005 ? `Interés ${formatARS(a.interest)}` : 'Sin interés'}
                          {a.principal > 0.005 ? ` · Capital ${formatARS(a.principal)}` : ''}
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="panel-footnote">
              Se muestra la parte del pago imputada a esta semana. Un mismo pago puede cubrir varias semanas.{' '}
              <Link to="/pagos" className="inline-link">
                Ver todos los pagos
              </Link>
            </p>
          </Card>
        </div>

        <div className="detail-side">
          <Card className={`panel state-card tone-border-${copy.tone}`}>
            <div className="card-kicker">ESTADO DE LA SEMANA</div>
            <div className="state-card-title">{copy.title}</div>
            <p className="state-card-text">{copy.body}</p>
            <dl className="state-facts">
              <div>
                <dt>Vencimiento</dt>
                <dd>{formatLongDate(week.startDate)}</dd>
              </div>
              <div>
                <dt>Días de mora</dt>
                <dd>{week.balance > 0.005 && week.overdue ? `${week.daysLate}` : week.daysLate > 0 ? `${week.daysLate}` : '0'}</dd>
              </div>
              <div>
                <dt>Fecha de cancelación total</dt>
                <dd>{week.onTime !== null ? formatNumericDate(week.paidOffDate ?? week.startDate) : '—'}</dd>
              </div>
            </dl>
            {week.balance > 0.005 && week.overdue && latestRate ? (
              <div className="daily-interest">
                <Info size={15} aria-hidden="true" />
                <span>
                  Hoy se suman aproximadamente{' '}
                  <strong>{formatARS(week.principalOutstanding * daily)}</strong> por día de interés
                  ({formatPercent(daily, 4)} diario, doble de la tasa {trimNumber(latestRate.ratePercent, 4)} %{' '}
                  {latestRate.basis === 'monthly' ? 'mensual' : 'anual'}).
                </span>
              </div>
            ) : null}
          </Card>

          {isOwner ? (
            <Card className="panel edit-card">
              <div className="panel-head">
                <div>
                  <div className="card-kicker">SOLO DUEÑO</div>
                  <h3>Editar conceptos de la semana</h3>
                </div>
                <PencilLine size={18} aria-hidden="true" className="muted-icon" />
              </div>
              <form className="stack-sm" onSubmit={saveWeek}>
                <div className="form-grid-3">
                  <Field label="Peajes" htmlFor="edit-tolls">
                    <div className="money-input">
                      <span aria-hidden="true">$</span>
                      <TextInput
                        id="edit-tolls"
                        inputMode="decimal"
                        value={tolls}
                        onChange={(e) => setTolls(e.target.value)}
                      />
                    </div>
                  </Field>
                  <Field label="Otros cargos" htmlFor="edit-extra">
                    <div className="money-input">
                      <span aria-hidden="true">$</span>
                      <TextInput
                        id="edit-extra"
                        inputMode="decimal"
                        value={extra}
                        onChange={(e) => setExtra(e.target.value)}
                      />
                    </div>
                  </Field>
                  <Field label="Descuentos" htmlFor="edit-discounts">
                    <div className="money-input">
                      <span aria-hidden="true">$</span>
                      <TextInput
                        id="edit-discounts"
                        inputMode="decimal"
                        value={discounts}
                        onChange={(e) => setDiscounts(e.target.value)}
                      />
                    </div>
                  </Field>
                </div>
                <Field label="Notas de la semana" htmlFor="edit-notes" hint="Opcional · visible para ambos">
                  <TextArea
                    id="edit-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej.: 2 días de inmovilización por reparación (cláusula 7)."
                  />
                </Field>
                <p className="field-hint">
                  Los peajes y otros cargos suman al total; los descuentos restan. Para días de inmovilización
                  atribuibles al locador, el descuento sugerido es alquiler ÷ 7 × días.
                </p>
                {formError ? <ErrorNote>{formError}</ErrorNote> : null}
                <div className="edit-actions">
                  <Button type="submit" loading={saving} disabled={!dirty}>
                    <Save size={16} aria-hidden="true" />
                    Guardar cambios
                  </Button>
                  {dirty ? <span className="dirty-note">Hay cambios sin guardar</span> : null}
                </div>
              </form>
            </Card>
          ) : null}
        </div>
      </div>

      <div className="week-pager">
        {prevWeek ? (
          <Link to={`/semanas/${prevWeek.weekNo}`} className="week-pager-link">
            <ChevronLeft size={16} aria-hidden="true" /> Semana {prevWeek.weekNo}
          </Link>
        ) : (
          <span />
        )}
        {nextWeek ? (
          <Link to={`/semanas/${nextWeek.weekNo}`} className="week-pager-link">
            Semana {nextWeek.weekNo} <ChevronRight size={16} aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {canPay ? (
        <PaymentDialog
          open={paymentOpen}
          onClose={() => setPaymentOpen(false)}
          presetAmount={week.balance > 0.005 ? week.balance : null}
        />
      ) : null}
    </>
  )
}

export function WeekDetailPage() {
  const { weekNo } = useParams()
  const { ledger } = useApp()
  const n = Number(weekNo)
  const week = ledger?.weeks.find((w) => w.weekNo === n)

  if (!ledger) return null
  if (!week) {
    return (
      <>
        <div className="detail-top">
          <Link to="/semanas" className="back-link">
            <ArrowLeft size={16} aria-hidden="true" /> Semanas
          </Link>
        </div>
        <Card>
          <EmptyState icon={<CircleAlert size={22} />} title="No encontramos esa semana">
            El número {weekNo} no corresponde a ninguna semana del contrato.
            <div style={{ marginTop: 16 }}>
              <Link to="/semanas" className="btn btn-primary btn-sm">
                Ver todas las semanas
              </Link>
            </div>
          </EmptyState>
        </Card>
      </>
    )
  }

  return <WeekDetail week={week} />
}
