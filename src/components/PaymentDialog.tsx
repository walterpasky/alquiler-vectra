import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Wallet } from 'lucide-react'
import { getRepository } from '../data'
import { isISO } from '../lib/dates'
import { computeLedger } from '../lib/engine'
import { formatARS, parseAmount } from '../lib/money'
import type { Payment } from '../lib/types'
import { useApp } from '../state/AppContext'
import { Button, ErrorNote, Field, Modal, Select, TextArea, TextInput } from './ui'

const METHODS = ['Transferencia', 'Mercado Pago', 'Efectivo', 'Depósito', 'Otro']

export function PaymentDialog({
  open,
  onClose,
  payment = null,
  presetAmount,
  presetDate,
}: {
  open: boolean
  onClose: () => void
  payment?: Payment | null
  presetAmount?: number | null
  presetDate?: string | null
}) {
  const { data, ledger, asOf, refresh, toast } = useApp()
  const [date, setDate] = useState(asOf)
  const [amountText, setAmountText] = useState('')
  const [method, setMethod] = useState('Transferencia')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError(null)
    setSaving(false)
    if (payment) {
      setDate(payment.paymentDate)
      setAmountText(String(payment.amount).replace('.', ','))
      setMethod(payment.method ?? 'Transferencia')
      setReference(payment.reference ?? '')
      setNotes(payment.notes ?? '')
    } else {
      setDate(presetDate ?? asOf)
      setAmountText(presetAmount && presetAmount > 0 ? String(Math.round(presetAmount * 100) / 100).replace('.', ',') : '')
      setMethod('Transferencia')
      setReference('')
      setNotes('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, payment, presetAmount, presetDate])

  const amount = parseAmount(amountText)
  const amountValid = Number.isFinite(amount) && amount > 0

  const preview = useMemo(() => {
    if (!open || !data || !ledger || !amountValid || !isISO(date) || date > asOf) return null
    try {
      const trialInput = {
        paymentDate: date,
        amount,
        method: method || null,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
        createdAt: new Date().toISOString(),
      }
      const trialPayments = payment
        ? data.payments.map((p) => (p.id === payment.id ? { ...p, ...trialInput } : p))
        : [...data.payments, { id: '__preview__', ...trialInput }]
      const trial = computeLedger({ ...data, payments: trialPayments }, asOf)
      const changes: Array<{ weekNo: number; delta: number }> = []
      for (const tw of trial.weeks) {
        const before = ledger.weeks.find((w) => w.weekNo === tw.weekNo)
        const delta = tw.applied - (before?.applied ?? 0)
        if (Math.abs(delta) > 0.01) changes.push({ weekNo: tw.weekNo, delta })
      }
      const positive = changes.filter((c) => c.delta > 0)
      const negative = changes.filter((c) => c.delta < 0)
      return { positive, negative, credit: trial.totals.credit - ledger.totals.credit }
    } catch {
      return null
    }
  }, [open, data, ledger, amountValid, amount, date, method, reference, notes, asOf, payment])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isISO(date)) return setError('Ingresá una fecha válida.')
    if (date > asOf) return setError('La fecha del pago no puede ser futura.')
    if (!Number.isFinite(amount) || amount <= 0) return setError('Ingresá un monto mayor a cero.')
    if (amount > 999_999_999_999) return setError('El monto es demasiado grande.')
    setSaving(true)
    try {
      const repo = getRepository()
      const input = {
        paymentDate: date,
        amount: Math.round(amount * 100) / 100,
        method: method.trim() || null,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
      }
      if (payment) await repo.updatePayment(payment.id, input)
      else await repo.addPayment(input)
      await refresh()
      toast('success', payment ? 'Pago actualizado.' : 'Pago registrado y aplicado a las semanas pendientes.')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el pago.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={payment ? 'Editar pago' : 'Registrar pago'}
      subtitle="Se imputa al saldo pendiente más antiguo: primero interés, luego capital."
    >
      <form className="stack-md" onSubmit={submit}>
        <div className="form-grid-2">
          <Field label="Fecha del pago" htmlFor="payment-date">
            <TextInput
              id="payment-date"
              type="date"
              value={date}
              max={asOf}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label="Monto" htmlFor="payment-amount">
            <div className="money-input">
              <span aria-hidden="true">$</span>
              <TextInput
                id="payment-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                autoFocus
                required
              />
            </div>
          </Field>
        </div>

        <div className="form-grid-2">
          <Field label="Medio de pago" htmlFor="payment-method">
            <Select id="payment-method" value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Referencia / comprobante" htmlFor="payment-ref" hint="Opcional">
            <TextInput
              id="payment-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="N° de operación"
              autoComplete="off"
            />
          </Field>
        </div>

        <Field label="Notas" htmlFor="payment-notes" hint="Opcional">
          <TextArea
            id="payment-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ej.: transferencia Banco Galicia"
          />
        </Field>

        {preview && (preview.positive.length > 0 || preview.negative.length > 0 || preview.credit > 0.01) ? (
          <div className="payment-preview" aria-live="polite">
            <div className="payment-preview-title">
              <Wallet size={15} aria-hidden="true" /> Al guardar se aplica a
            </div>
            <ul>
              {preview.positive.slice(0, 4).map((c) => (
                <li key={`pos-${c.weekNo}`}>
                  Semana {c.weekNo} <strong>{formatARS(c.delta)}</strong>
                </li>
              ))}
              {preview.positive.length > 4 ? <li>y {preview.positive.length - 4} semanas más…</li> : null}
              {preview.negative.slice(0, 2).map((c) => (
                <li key={`neg-${c.weekNo}`}>
                  Se reduce la imputación de la semana {c.weekNo} <strong>{formatARS(c.delta)}</strong>
                </li>
              ))}
              {preview.credit > 0.01 ? <li>Saldo a favor: <strong>{formatARS(preview.credit)}</strong></li> : null}
            </ul>
          </div>
        ) : null}

        {error ? <ErrorNote>{error}</ErrorNote> : null}

        <div className="dialog-actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" loading={saving}>
            {payment ? 'Guardar cambios' : 'Registrar pago'}
            {!saving ? <ArrowRight size={16} aria-hidden="true" /> : null}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
