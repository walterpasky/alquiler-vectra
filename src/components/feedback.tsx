import { AlertCircle, AlertOctagon, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import { useApp } from '../state/AppContext'
import type { AlertSeverity, ContractAlert, WeekResult, WeekStatus } from '../lib/types'
import { cx } from './ui'

export type Tone = 'success' | 'late' | 'warning' | 'info' | 'danger' | 'neutral' | 'dashed'

export interface StatusInfo {
  label: string
  tone: Tone
}

export function getStatusInfo(week: Pick<WeekResult, 'status' | 'overdue' | 'daysLate'>): StatusInfo {
  const status: WeekStatus = week.status
  if (status === 'pagada') return { label: 'Pagada', tone: 'success' }
  if (status === 'pagada_tarde') return { label: 'Pagada con mora', tone: 'late' }
  if (status === 'parcial') {
    return week.overdue
      ? { label: 'Parcial vencida', tone: 'danger' }
      : { label: 'Pago parcial', tone: 'warning' }
  }
  if (status === 'vencida') return { label: 'Vencida', tone: 'danger' }
  if (status === 'en_curso') {
    return week.overdue ? { label: 'En curso · en mora', tone: 'warning' } : { label: 'En curso', tone: 'info' }
  }
  if (status === 'pendiente') return { label: 'Pendiente', tone: 'neutral' }
  return { label: 'Falta UF', tone: 'dashed' }
}

export function StatusPill({ week }: { week: Pick<WeekResult, 'status' | 'overdue' | 'daysLate'> }) {
  const info = getStatusInfo(week)
  return (
    <span className={cx('status-pill', `tone-${info.tone}`)}>
      <span className="status-dot" aria-hidden="true" />
      {info.label}
    </span>
  )
}

const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  critical: 'Atención urgente',
  warning: 'Aviso',
  info: 'Recordatorio',
  success: 'Todo en orden',
}

function AlertIcon({ severity }: { severity: AlertSeverity }) {
  if (severity === 'critical') return <AlertOctagon size={20} aria-hidden="true" />
  if (severity === 'warning') return <AlertTriangle size={20} aria-hidden="true" />
  if (severity === 'success') return <CheckCircle2 size={20} aria-hidden="true" />
  return <Info size={20} aria-hidden="true" />
}

export function AlertList({ alerts, heading = true }: { alerts: ContractAlert[]; heading?: boolean }) {
  if (alerts.length === 0) return null
  return (
    <div className="alert-list">
      {heading ? <h2 className="section-title">Alertas y recordatorios</h2> : null}
      <div className="alert-stack">
        {alerts.map((alert) => (
          <div key={alert.id} className={cx('alert', `alert-${alert.severity}`)} role="note">
            <div className="alert-icon">
              <AlertIcon severity={alert.severity} />
            </div>
            <div className="alert-body">
              <div className="alert-kicker">
                {SEVERITY_LABEL[alert.severity]}
                {alert.clause ? <span className="alert-clause">{alert.clause}</span> : null}
              </div>
              <div className="alert-title">{alert.title}</div>
              <p className="alert-message">{alert.message}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ToastStack() {
  const { toasts, dismissToast } = useApp()
  if (toasts.length === 0) return null
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((t) => (
        <div key={t.id} className={cx('toast', `toast-${t.kind}`)} role="status">
          <span className="toast-icon">
            {t.kind === 'success' ? (
              <CheckCircle2 size={18} aria-hidden="true" />
            ) : t.kind === 'error' ? (
              <AlertCircle size={18} aria-hidden="true" />
            ) : (
              <Info size={18} aria-hidden="true" />
            )}
          </span>
          <span className="toast-text">{t.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Cerrar notificación"
            onClick={() => dismissToast(t.id)}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
