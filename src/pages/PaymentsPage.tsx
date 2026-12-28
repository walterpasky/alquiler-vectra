import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, ShieldCheck, Trash2, Wallet } from 'lucide-react'
import { PaymentDialog } from '../components/PaymentDialog'
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
} from '../components/ui'
import { getRepository } from '../data'
import { formatLongDate, formatMonthKey, formatNumericDate, yearMonth } from '../lib/dates'
import { formatARS } from '../lib/money'
import type { Payment } from '../lib/types'
import { useApp } from '../state/AppContext'

interface AllocSummary {
  weekNo: number
  amount: number
}

export function PaymentsPage() {
  const { profile, data, ledger, asOf, refresh, toast, loadingData } = useApp()
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Payment | null>(null)
  const [toDelete, setToDelete] = useState<Payment | null>(null)
  const [deleting, setDeleting] = useState(false)

  const sortedPayments = useMemo<Payment[]>(() => {
    if (!data) return []
    return [...data.payments].sort(
      (a, b) =>
        b.paymentDate.localeCompare(a.paymentDate) ||
        (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
    )
  }, [data])

  const allocationsByPayment = useMemo(() => {
    const map = new Map<string, AllocSummary[]>()
    if (!ledger) return map
    for (const w of ledger.weeks) {
      for (const a of w.allocations) {
        const list = map.get(a.paymentId) ?? []
        list.push({ weekNo: w.weekNo, amount: a.interest + a.principal })
        map.set(a.paymentId, list)
      }
    }
    return map
  }, [ledger])

  if (!profile || !data || !ledger) return null
  const isOwner = profile.role === 'owner'
  const t = ledger.totals
  const nextPending = ledger.weeks.find((w) => w.base !== null && w.balance > 0.005) ?? null

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    try {
      const repo = getRepository()
      await repo.deletePayment(toDelete.id)
      await refresh()
      toast('success', 'Pago eliminado. Se recalcularon los intereses.')
      setToDelete(null)
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'No se pudo eliminar el pago.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="HISTORIAL DE COBROS"
        title="Pagos"
        subtitle={
          sortedPayments.length > 0
            ? `${sortedPayments.length} ${sortedPayments.length === 1 ? 'pago registrado' : 'pagos registrados'} · total cobrado ${formatARS(t.collected)}.`
            : 'Todavía no hay pagos registrados.'
        }
        actions={
          isOwner ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={17} aria-hidden="true" />
              Nuevo pago
            </Button>
          ) : null
        }
      />

      {sortedPayments.length === 0 ? (
        <Card>
          <EmptyState icon={<Wallet size={24} />} title="Sin pagos registrados">
            {isOwner
              ? 'Cargá el primer pago con el botón «Nuevo pago».'
              : 'Cuando el dueño registre un pago, va a aparecer acá.'}
          </EmptyState>
        </Card>
      ) : (
        <Card className="payments-card">
          <ul className="payment-list">
            {sortedPayments.map((p) => {
              const allocs = allocationsByPayment.get(p.id) ?? []
              const appliedSum = allocs.reduce((acc, a) => acc + a.amount, 0)
              const day = p.paymentDate.slice(8, 10)
              const monthShort = formatMonthKey(yearMonth(p.paymentDate), { short: true }).split(' ')[0]
              return (
                <li key={p.id} className="payment-row">
                  <div className="pay-date pay-date-lg" aria-hidden="true">
                    <strong>{day}</strong>
                    <span>{monthShort}</span>
                  </div>

                  <div className="payment-main">
                    <div className="payment-headline">
                      <strong className="payment-amount">{formatARS(p.amount)}</strong>
                      {p.method ? <span className="payment-method">{p.method}</span> : null}
                    </div>
                    <div className="payment-meta">
                      {formatLongDate(p.paymentDate, { weekday: false })}
                      {p.reference ? ` · Ref. ${p.reference}` : ''}
                    </div>
                    {p.notes ? <p className="payment-notes">{p.notes}</p> : null}
                    {allocs.length > 0 ? (
                      <div className="payment-alloc">
                        <span>Aplicado a</span>
                        {allocs.slice(0, 4).map((a) => (
                          <Link key={a.weekNo} to={`/semanas/${a.weekNo}`} className="alloc-chip">
                            Semana {a.weekNo} · {formatARS(a.amount)}
                          </Link>
                        ))}
                        {allocs.length > 4 ? <span className="alloc-more">+{allocs.length - 4} más</span> : null}
                        {p.amount - appliedSum > 0.01 ? (
                          <span className="alloc-credit">A favor: {formatARS(p.amount - appliedSum)}</span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {isOwner ? (
                    <div className="payment-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Editar pago de ${formatARS(p.amount)} del ${formatNumericDate(p.paymentDate)}`}
                        title="Editar pago"
                        onClick={() => setEditing(p)}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        aria-label={`Eliminar pago de ${formatARS(p.amount)} del ${formatNumericDate(p.paymentDate)}`}
                        title="Eliminar pago"
                        onClick={() => setToDelete(p)}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <div className="info-note">
        <ShieldCheck size={17} aria-hidden="true" />
        <p>
          Los pagos se imputan automáticamente a la semana pendiente más antigua: primero al interés devengado y
          después al capital. Si un pago sobra, queda como saldo a favor o como pago adelantado de semanas
          futuras. {isOwner ? 'Podés editar o eliminar un pago; los cálculos se rehacen al instante.' : 'Tu usuario puede consultar el historial, pero no modificarlo.'}
        </p>
      </div>

      {isOwner ? (
        <>
          <PaymentDialog
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            presetAmount={nextPending?.balance ?? null}
          />
          <PaymentDialog
            open={editing !== null}
            onClose={() => setEditing(null)}
            payment={editing}
          />
          <ConfirmDialog
            open={toDelete !== null}
            title="Eliminar pago"
            message={
              <>
                ¿Eliminar el pago de <strong>{toDelete ? formatARS(toDelete.amount) : ''}</strong> del{' '}
                {toDelete ? formatNumericDate(toDelete.paymentDate) : ''}?
                <br />
                Se recalcularán los saldos y los intereses de las semanas afectadas. Esta acción no se puede deshacer.
              </>
            }
            confirmLabel="Eliminar pago"
            danger
            loading={deleting}
            onConfirm={() => void confirmDelete()}
            onCancel={() => {
              if (!deleting) setToDelete(null)
            }}
          />
        </>
      ) : null}

      {loadingData ? <span className="sr-only">Actualizando datos…</span> : null}
    </>
  )
}
