import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { CalendarPlus, Info, Plus, Tags, Trash2 } from 'lucide-react'
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorNote,
  Field,
  Modal,
  PageHeader,
  Select,
  TextArea,
  TextInput,
} from '../components/ui'
import { getRepository } from '../data'
import { isISO, formatNumericDate, formatShortDate } from '../lib/dates'
import {
  computeLedger,
  dailyPunitiveRate,
  interestRateAt,
  sortInterestRates,
  sortUfRates,
  ufAt,
} from '../lib/engine'
import { formatARS, formatNumber, formatPercent, parseAmount } from '../lib/money'
import {
  bimestreLabel,
  bimestreLabelLong,
  nextUfBoundary,
  trimNumber,
} from '../lib/presentation'
import type { InterestRate, RateBasis, UfRate } from '../lib/types'
import { useApp } from '../state/AppContext'

function UfRateDialog({ open, onClose, defaultDate }: { open: boolean; onClose: () => void; defaultDate: string }) {
  const { refresh, toast } = useApp()
  const [date, setDate] = useState(defaultDate)
  const [valueText, setValueText] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setDate(defaultDate)
    setValueText('')
    setNote('')
    setError(null)
    setSaving(false)
  }, [open, defaultDate])

  const value = parseAmount(valueText)
  const valid = Number.isFinite(value) && value > 0 && isISO(date)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isISO(date)) return setError('Ingresá una fecha de vigencia válida.')
    if (!Number.isFinite(value) || value <= 0) return setError('Ingresá el valor de la UF (mayor a cero).')
    setSaving(true)
    try {
      await getRepository().addUfRate({
        effectiveFrom: date,
        value: Math.round(value * 100) / 100,
        note: note.trim() || null,
      })
      await refresh()
      toast('success', 'Valor de UF agregado.')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la UF.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agregar valor de UF"
      subtitle="Un valor por bimestre. Se aplica a las semanas cuyo jueves cae desde la fecha de vigencia."
    >
      <form className="stack-md" onSubmit={submit}>
        <Field label="Vigente desde" htmlFor="uf-date" hint="Para el bimestre ene–feb, usá el 1/1. Para mar–abr, el 1/3, etc.">
          <TextInput id="uf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Valor de la Unidad Fija" htmlFor="uf-value">
          <div className="money-input">
            <span aria-hidden="true">$</span>
            <TextInput
              id="uf-value"
              inputMode="decimal"
              autoFocus
              placeholder="Ej.: 2450"
              value={valueText}
              onChange={(e) => setValueText(e.target.value)}
              required
            />
          </div>
        </Field>
        {valid ? (
          <div className="rate-preview">
            Alquiler semanal = <strong>110 × {formatARS(value)} = {formatARS(value * 110)}</strong>
          </div>
        ) : null}
        <Field label="Nota" htmlFor="uf-note" hint="Opcional: fuente o resolución">
          <TextArea
            id="uf-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej.: valor publicado en infraccionesba.gba.gob.ar"
          />
        </Field>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <div className="dialog-actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Agregar UF
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function InterestRateDialog({
  open,
  onClose,
  defaultDate,
  defaultBasis,
}: {
  open: boolean
  onClose: () => void
  defaultDate: string
  defaultBasis: RateBasis
}) {
  const { refresh, toast } = useApp()
  const [date, setDate] = useState(defaultDate)
  const [rateText, setRateText] = useState('')
  const [basis, setBasis] = useState<RateBasis>(defaultBasis)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setDate(defaultDate)
    setBasis(defaultBasis)
    setRateText('')
    setNote('')
    setError(null)
    setSaving(false)
  }, [open, defaultDate, defaultBasis])

  const rate = parseAmount(rateText)
  const valid = Number.isFinite(rate) && rate > 0 && rate < 1000 && isISO(date)
  const baseDays = basis === 'monthly' ? 30 : 365
  const daily = valid ? (2 * (rate / 100)) / baseDays : 0

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isISO(date)) return setError('Ingresá una fecha de vigencia válida.')
    if (!Number.isFinite(rate) || rate <= 0 || rate >= 1000) return setError('Ingresá una tasa válida en porcentaje.')
    setSaving(true)
    try {
      await getRepository().addInterestRate({
        effectiveFrom: date,
        ratePercent: Math.round(rate * 1_000_000) / 1_000_000,
        basis,
        note: note.trim() || null,
      })
      await refresh()
      toast('success', 'Tasa de mora agregada.')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la tasa.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agregar tasa de mora"
      subtitle="Se usa el doble de la tasa publicada, proporcional por día según su base."
    >
      <form className="stack-md" onSubmit={submit}>
        <div className="form-grid-2">
          <Field label="Vigente desde" htmlFor="rate-date" hint="Se aplica a los días desde esta fecha.">
            <TextInput id="rate-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Tasa publicada (%)" htmlFor="rate-value" hint="Ej.: 2,361 o 23,61">
            <TextInput
              id="rate-value"
              inputMode="decimal"
              autoFocus
              placeholder="Ej.: 2,361"
              value={rateText}
              onChange={(e) => setRateText(e.target.value)}
              required
            />
          </Field>
        </div>
        <Field
          label="Tipo de tasa publicada"
          htmlFor="rate-basis"
          hint="El contrato dice: doble de la Tasa Activa Cartera General BNA, proporcional por día."
        >
          <Select id="rate-basis" value={basis} onChange={(e) => setBasis(e.target.value as RateBasis)}>
            <option value="monthly">Mensual · se divide por 30 días</option>
            <option value="annual">Anual · se divide por 365 días</option>
          </Select>
        </Field>
        {valid ? (
          <div className="rate-preview">
            <div>
              Tasa diaria punitoria: <strong>{formatPercent(daily, 4)}</strong> (2 × {trimNumber(rate, 4)} % ÷ {baseDays})
            </div>
            <div>
              Por cada $100.000 de capital adeudado: <strong>{formatARS(100000 * daily)}</strong> por día.
            </div>
          </div>
        ) : null}
        <Field label="Nota" htmlFor="rate-note" hint="Opcional: fuente o fecha de consulta">
          <TextArea
            id="rate-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej.: tasa publicada por el Banco Nación / BCRA"
          />
        </Field>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <div className="dialog-actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            Agregar tasa
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function RatesPage() {
  const { profile, data, ledger, asOf, refresh, toast } = useApp()
  const [ufOpen, setUfOpen] = useState(false)
  const [rateOpen, setRateOpen] = useState(false)
  const [toDeleteUf, setToDeleteUf] = useState<UfRate | null>(null)
  const [toDeleteRate, setToDeleteRate] = useState<InterestRate | null>(null)
  const [deleting, setDeleting] = useState(false)

  if (!profile || !data || !ledger) return null
  if (profile.role !== 'owner') return <Navigate to="/" replace />

  const sortedUf = sortUfRates(data.ufRates)
  const currentUf = ufAt(sortedUf, asOf)
  const sortedRates = sortInterestRates(data.interestRates)
  const currentRate = interestRateAt(sortedRates, asOf)
  const ufHistory = [...sortedUf].reverse()
  const rateHistory = [...sortedRates].reverse()
  const nextUf = nextUfBoundary(asOf)
  const units = Number(data.contract.weeklyUfUnits)

  let extraMissing = 0
  if (toDeleteUf) {
    try {
      const trial = computeLedger({ ...data, ufRates: data.ufRates.filter((r) => r.id !== toDeleteUf.id) }, asOf)
      extraMissing = Math.max(0, trial.totals.missingUfWeeks - ledger.totals.missingUfWeeks)
    } catch {
      extraMissing = 0
    }
  }

  async function confirmDelete() {
    setDeleting(true)
    try {
      const repo = getRepository()
      if (toDeleteUf) {
        await repo.deleteUfRate(toDeleteUf.id)
        toast('success', 'Valor de UF eliminado.')
        setToDeleteUf(null)
      } else if (toDeleteRate) {
        await repo.deleteInterestRate(toDeleteRate.id)
        toast('success', 'Tasa de mora eliminada.')
        setToDeleteRate(null)
      }
      await refresh()
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'No se pudo eliminar.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="UNIDAD FIJA Y TASA DE MORA"
        title="Tarifas y valores"
        subtitle="Cargá la UF de cada bimestre y la tasa de mora cuando cambie. Los cálculos usan siempre el valor vigente a cada fecha."
      />

      <div className="rate-hero-grid">
        <Card className="rate-hero-card">
          <div className="rate-hero-top">
            <span className="card-kicker">UNIDAD FIJA (UF)</span>
            <span className="rate-badge">{currentUf ? bimestreLabel(currentUf.effectiveFrom) : 'pendiente'}</span>
          </div>
          {currentUf ? (
            <>
              <div className="rate-hero-value">{formatARS(currentUf.value)}</div>
              <p className="rate-hero-sub">
                Alquiler semanal: <strong>{formatARS(units * currentUf.value)}</strong> ({trimNumber(units, 2)} UF)
              </p>
              <p className="rate-hero-meta">
                Vigente desde el {formatNumericDate(currentUf.effectiveFrom)} · rige {bimestreLabelLong(currentUf.effectiveFrom)}
              </p>
            </>
          ) : (
            <>
              <div className="rate-hero-value rate-hero-missing">Sin UF cargada</div>
              <p className="rate-hero-sub">El bimestre en curso todavía no tiene valor: las semanas quedan «a confirmar».</p>
            </>
          )}
          <div className="rate-hero-foot">
            <span>
              Próxima actualización: <strong>{formatShortDate(nextUf, { year: true })}</strong>
            </span>
            <Button size="sm" onClick={() => setUfOpen(true)}>
              <Plus size={15} aria-hidden="true" /> Agregar UF
            </Button>
          </div>
        </Card>

        <Card className="rate-hero-card">
          <div className="rate-hero-top">
            <span className="card-kicker">TASA DE MORA</span>
            <span className="rate-badge">{currentRate ? (currentRate.basis === 'monthly' ? 'mensual' : 'anual') : 'pendiente'}</span>
          </div>
          {currentRate ? (
            <>
              <div className="rate-hero-value">{trimNumber(currentRate.ratePercent, 4)} %</div>
              <p className="rate-hero-sub">
                Tasa diaria punitoria: <strong>{formatPercent(dailyPunitiveRate(currentRate), 4)}</strong>
              </p>
              <p className="rate-hero-meta">
                Vigente desde el {formatNumericDate(currentRate.effectiveFrom)} · se aplica el doble de la tasa publicada, base{' '}
                {currentRate.basis === 'monthly' ? '30' : '365'} días.
              </p>
            </>
          ) : (
            <>
              <div className="rate-hero-value rate-hero-missing">Sin tasa cargada</div>
              <p className="rate-hero-sub">Sin tasa vigente no se calcula interés punitorio.</p>
            </>
          )}
          <div className="rate-hero-foot">
            <span>
              {currentRate
                ? `Por cada $100.000 de capital: ${formatARS(100000 * dailyPunitiveRate(currentRate))} por día`
                : 'Cargá la tasa publicada'}
            </span>
            <Button size="sm" onClick={() => setRateOpen(true)}>
              <Plus size={15} aria-hidden="true" /> Agregar tasa
            </Button>
          </div>
        </Card>
      </div>

      <div className="rate-columns">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <div className="card-kicker">HISTORIAL</div>
              <h3>Valores de UF</h3>
            </div>
            <CalendarPlus size={19} aria-hidden="true" className="muted-icon" />
          </div>
          {ufHistory.length === 0 ? (
            <p className="panel-sub">Todavía no hay valores de UF.</p>
          ) : (
            <ul className="rate-list">
              {ufHistory.map((r) => {
                const isCurrent = currentUf?.id === r.id
                return (
                  <li key={r.id} className={isCurrent ? 'rate-item is-current' : 'rate-item'}>
                    <div className="rate-item-main">
                      <div className="rate-item-value">{formatARS(r.value)}</div>
                      <div className="rate-item-sub">
                        {bimestreLabelLong(r.effectiveFrom)} · desde {formatNumericDate(r.effectiveFrom)}
                        {isCurrent ? <span className="current-tag">vigente</span> : null}
                      </div>
                      <div className="rate-item-rent">110 UF = {formatARS(units * r.value)}</div>
                      {r.note ? <div className="rate-item-note">{r.note}</div> : null}
                    </div>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label={`Eliminar UF de ${formatARS(r.value)} (${bimestreLabel(r.effectiveFrom)})`}
                      onClick={() => setToDeleteUf(r)}
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <div className="card-kicker">HISTORIAL</div>
              <h3>Tasas de mora</h3>
            </div>
            <Tags size={19} aria-hidden="true" className="muted-icon" />
          </div>
          {rateHistory.length === 0 ? (
            <p className="panel-sub">Todavía no hay tasas cargadas.</p>
          ) : (
            <ul className="rate-list">
              {rateHistory.map((r) => {
                const isCurrent = currentRate?.id === r.id
                return (
                  <li key={r.id} className={isCurrent ? 'rate-item is-current' : 'rate-item'}>
                    <div className="rate-item-main">
                      <div className="rate-item-value">
                        {trimNumber(r.ratePercent, 4)} %{' '}
                        <small>{r.basis === 'monthly' ? 'mensual' : 'anual'}</small>
                      </div>
                      <div className="rate-item-sub">
                        Desde {formatNumericDate(r.effectiveFrom)} · diaria punitoria{' '}
                        {formatPercent(dailyPunitiveRate(r), 4)}
                        {isCurrent ? <span className="current-tag">vigente</span> : null}
                      </div>
                      <div className="rate-item-rent">
                        Fórmula: 2 × {trimNumber(r.ratePercent, 4)} % ÷ {r.basis === 'monthly' ? 30 : 365} días
                      </div>
                      {r.note ? <div className="rate-item-note">{r.note}</div> : null}
                    </div>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label={`Eliminar tasa de ${trimNumber(r.ratePercent, 4)} % desde ${formatNumericDate(r.effectiveFrom)}`}
                      onClick={() => setToDeleteRate(r)}
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>

      <div className="info-note">
        <Info size={17} aria-hidden="true" />
        <div>
          <strong>Cómo se aplican.</strong>
          <p>
            La UF se toma al valor vigente del bimestre del jueves de inicio de la semana (agenda: 1/1, 1/3, 1/5, 1/7, 1/9
            y 1/11). La tasa es la publicada por el Banco Nación / BCRA: el contrato ordena usar el <strong>doble</strong>{' '}
            y calcularla por día sobre base 365 si es anual, o base 30 si es mensual. Cada día de mora usa la tasa cuya
            vigencia está activa ese día.
          </p>
          <p>
            Fuentes oficiales: unidad fija en <a href="https://infraccionesba.gba.gob.ar/unidad-fija-detalle" target="_blank" rel="noreferrer">infraccionesba.gba.gob.ar</a> y tasas en{' '}
            <a href="https://www.bna.com.ar/home/informacionalusuariofinanciero" target="_blank" rel="noreferrer">bna.com.ar</a>.
            La carga es manual y queda registrada con su fecha de vigencia.
          </p>
        </div>
      </div>

      <div className="rate-mobile-actions mobile-only">
        <Button block onClick={() => setUfOpen(true)}>
          <Plus size={16} aria-hidden="true" /> Agregar UF
        </Button>
        <Button block variant="secondary" onClick={() => setRateOpen(true)}>
          <Plus size={16} aria-hidden="true" /> Agregar tasa
        </Button>
      </div>

      <UfRateDialog open={ufOpen} onClose={() => setUfOpen(false)} defaultDate={nextUf} />
      <InterestRateDialog
        open={rateOpen}
        onClose={() => setRateOpen(false)}
        defaultDate={asOf}
        defaultBasis={currentRate?.basis ?? 'monthly'}
      />

      <ConfirmDialog
        open={toDeleteUf !== null}
        title="Eliminar valor de UF"
        message={
          <>
            ¿Eliminar la UF de <strong>{toDeleteUf ? formatARS(toDeleteUf.value) : ''}</strong> ({toDeleteUf ? bimestreLabel(toDeleteUf.effectiveFrom) : ''})?
            {extraMissing > 0 ? (
              <>
                <br />
                Al eliminarla, <strong>{extraMissing} {extraMissing === 1 ? 'semana queda' : 'semanas quedan'}</strong> sin valor de UF y pasan a «a confirmar».
              </>
            ) : null}
            <br />
            Se recalcularán los alquileres afectados.
          </>
        }
        confirmLabel="Eliminar UF"
        danger
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!deleting) setToDeleteUf(null)
        }}
      />

      <ConfirmDialog
        open={toDeleteRate !== null}
        title="Eliminar tasa de mora"
        message={
          <>
            ¿Eliminar la tasa de <strong>{toDeleteRate ? trimNumber(toDeleteRate.ratePercent, 4) : ''} %</strong>{' '}
            {toDeleteRate ? `(${toDeleteRate.basis === 'monthly' ? 'mensual' : 'anual'})` : ''} vigente desde{' '}
            {toDeleteRate ? formatNumericDate(toDeleteRate.effectiveFrom) : ''}?
            <br />
            Los días que usaban esta tasa pasarán a regirse por la tasa anterior, o quedarán sin interés si no hay otra.
          </>
        }
        confirmLabel="Eliminar tasa"
        danger
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!deleting) setToDeleteRate(null)
        }}
      />
    </>
  )
}
