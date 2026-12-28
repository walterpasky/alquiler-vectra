import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { StatusPill } from '../components/feedback'
import { Button, Card, EmptyState, PageHeader, ProgressBar, cx } from '../components/ui'
import { formatLongDate, formatShortDate } from '../lib/dates'
import { formatARS } from '../lib/money'
import { weekRange } from '../lib/presentation'
import type { WeekResult } from '../lib/types'
import { useApp } from '../state/AppContext'

type FilterKey = 'todas' | 'por_cobrar' | 'pagadas' | 'en_mora' | 'sin_uf'

const PAGE = 12

export function WeeksPage() {
  const { ledger, asOf } = useApp()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<FilterKey>('todas')
  const [visible, setVisible] = useState(PAGE)

  const weeks = ledger?.weeks ?? []
  const currentWeekNo = ledger?.totals.currentWeekNo ?? null

  useEffect(() => {
    if (!currentWeekNo) return
    setVisible((v) => Math.max(v, Math.ceil((currentWeekNo + 1) / PAGE) * PAGE))
  }, [currentWeekNo])

  const filters = useMemo(() => {
    const defs: Array<{ key: FilterKey; label: string; test: (w: WeekResult) => boolean }> = [
      { key: 'todas', label: 'Todas', test: () => true },
      { key: 'por_cobrar', label: 'Por cobrar', test: (w) => w.base !== null && w.balance > 0.005 },
      { key: 'pagadas', label: 'Pagadas', test: (w) => w.onTime !== null && w.balance <= 0.005 },
      { key: 'en_mora', label: 'En mora', test: (w) => w.overdue },
      { key: 'sin_uf', label: 'A confirmar', test: (w) => w.missingUf },
    ]
    return defs.map((d) => ({ ...d, count: weeks.filter(d.test).length }))
  }, [weeks])

  if (!ledger) return null

  const currentFilter = filters.find((f) => f.key === filter) ?? filters[0]
  const filtered = weeks.filter(currentFilter.test)
  const shown = filtered.slice(0, visible)
  const first = weeks[0]
  const last = weeks[weeks.length - 1]
  const remaining = filtered.length - shown.length

  function pickFilter(key: FilterKey) {
    setFilter(key)
    setVisible(
      key === 'todas' && currentWeekNo
        ? Math.max(PAGE, Math.ceil((currentWeekNo + 1) / PAGE) * PAGE)
        : PAGE,
    )
    window.scrollTo({ top: 0, behavior: 'auto' })
  }

  return (
    <>
      <PageHeader
        eyebrow={`${weeks.length} SEMANAS · CONTRATO DESDE ${formatShortDate(first.startDate, { year: true }).toUpperCase()}`}
        title="Semanas"
        subtitle={`Períodos de jueves a miércoles, del ${formatLongDate(first.startDate, { weekday: false })} al ${formatLongDate(last.endDate, { weekday: false })}. ${asOf ? 'Los importes se recalculan al día de hoy.' : ''}`}
      />

      <div className="filter-row" role="group" aria-label="Filtrar semanas">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            className={cx('filter-chip', filter === f.key && 'active')}
            aria-pressed={filter === f.key}
            onClick={() => pickFilter(f.key)}
          >
            {f.label}
            <span className="filter-count">{f.count}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Card>
          <EmptyState title="No hay semanas en este filtro">
            Probá con otro filtro para ver el resto del contrato.
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card className="table-card desktop-only">
            <div className="table-scroll">
              <table className="weeks-table">
                <thead>
                  <tr>
                    <th>Semana</th>
                    <th>Estado</th>
                    <th className="num">Alquiler</th>
                    <th className="num">Cuota</th>
                    <th className="num">Peajes</th>
                    <th className="num">Interés</th>
                    <th className="num">Total</th>
                    <th className="num">Pagado</th>
                    <th className="num">Saldo</th>
                    <th aria-label="Abrir" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((w) => {
                    const has = w.base !== null
                    return (
                      <tr
                        key={w.id}
                        className={cx(
                          'week-row',
                          w.weekNo === currentWeekNo && 'is-current',
                          w.overdue && 'is-overdue',
                        )}
                        onClick={() => navigate(`/semanas/${w.weekNo}`)}
                      >
                        <td>
                          <Link
                            to={`/semanas/${w.weekNo}`}
                            className="week-row-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            Semana {w.weekNo}
                            {w.weekNo === currentWeekNo ? <span className="current-tag">actual</span> : null}
                          </Link>
                          <div className="cell-sub">{weekRange(w)}</div>
                        </td>
                        <td>
                          <StatusPill week={w} />
                        </td>
                        <td className="num">{has ? formatARS(w.rent) : '—'}</td>
                        <td className="num">{has ? formatARS(w.debtInstallment) : '—'}</td>
                        <td className="num">{has ? formatARS(w.tolls) : '—'}</td>
                        <td className="num">{has ? formatARS(w.interest) : '—'}</td>
                        <td className="num strong">{has ? formatARS(w.total) : 'A confirmar'}</td>
                        <td className="num">{has ? formatARS(w.applied) : '—'}</td>
                        <td className={cx('num', 'strong', has && w.balance > 0.005 && 'text-danger')}>
                          {has ? formatARS(w.balance) : '—'}
                        </td>
                        <td className="row-arrow">
                          <ChevronRight size={17} aria-hidden="true" />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="week-cards mobile-only">
            {shown.map((w) => {
              const has = w.base !== null
              return (
                <Link
                  key={w.id}
                  to={`/semanas/${w.weekNo}`}
                  className={cx(
                    'week-card',
                    w.weekNo === currentWeekNo && 'is-current',
                    w.overdue && 'is-overdue',
                  )}
                >
                  <div className="week-card-top">
                    <div>
                      <div className="week-card-num">
                        Semana {w.weekNo}
                        {w.weekNo === currentWeekNo ? <span className="current-tag">actual</span> : null}
                      </div>
                      <div className="week-card-dates">{weekRange(w)}</div>
                    </div>
                    <StatusPill week={w} />
                  </div>
                  <div className="week-card-amounts">
                    <div>
                      <span>Total</span>
                      <strong>{has ? formatARS(w.total) : 'A confirmar'}</strong>
                    </div>
                    <div>
                      <span>Pagado</span>
                      <strong>{has ? formatARS(w.applied) : '—'}</strong>
                    </div>
                    <div>
                      <span>Saldo</span>
                      <strong className={has && w.balance > 0.005 ? 'text-danger' : undefined}>
                        {has ? formatARS(w.balance) : '—'}
                      </strong>
                    </div>
                  </div>
                  {has ? (
                    <ProgressBar
                      value={w.total ? w.applied / w.total : 0}
                      tone={w.onTime !== null ? (w.onTime ? 'success' : 'neutral') : w.overdue ? 'warning' : 'info'}
                      label={`Pagado de la semana ${w.weekNo}`}
                    />
                  ) : null}
                  <div className="week-card-foot">
                    <span>
                      Vence {formatShortDate(w.startDate)}
                      {has && w.daysLate > 0 && w.balance > 0.005
                        ? ` · ${w.daysLate} ${w.daysLate === 1 ? 'día' : 'días'} de mora`
                        : ''}
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </div>
                </Link>
              )
            })}
          </div>

          {remaining > 0 ? (
            <div className="load-more">
              <Button variant="secondary" onClick={() => setVisible((v) => v + PAGE)}>
                Ver {Math.min(remaining, PAGE)} semanas más
                <ChevronDown size={16} aria-hidden="true" />
              </Button>
              <span className="load-more-count">
                Mostrando {shown.length} de {filtered.length}
              </span>
            </div>
          ) : null}
        </>
      )}

      <p className="footnote">
        <strong>Total</strong> suma alquiler + cuota del plan + peajes + otros cargos − descuentos + interés.
        Los pagos se imputan a la semana pendiente más antigua (primero interés, luego capital).
      </p>
    </>
  )
}
