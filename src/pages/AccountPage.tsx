import { useState, type FormEvent } from 'react'
import { LogOut, ShieldCheck } from 'lucide-react'
import { Button, Card, ErrorNote, Field, PageHeader, TextInput } from '../components/ui'
import { getRepository } from '../data'
import { formatLongDate } from '../lib/dates'
import { formatARS, formatNumber } from '../lib/money'
import { useApp } from '../state/AppContext'

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export function AccountPage() {
  const { profile, data, ledger, demo, signOut, toast } = useApp()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [pwError, setPwError] = useState<string | null>(null)
  const [pwSaving, setPwSaving] = useState(false)

  if (!profile || !data || !ledger) return null
  const isOwner = profile.role === 'owner'
  const contract = data.contract
  const debtTotal =
    Number(contract.debtFirstInstallment) + Number(contract.debtRegularInstallment) * Number(contract.debtRegularCount)

  async function changePassword(e: FormEvent) {
    e.preventDefault()
    setPwError(null)
    if (!current) return setPwError('Ingresá tu contraseña actual.')
    if (next.length < 8) return setPwError('La nueva contraseña debe tener al menos 8 caracteres.')
    if (next !== repeat) return setPwError('La nueva contraseña y su repetición no coinciden.')
    if (next === current) return setPwError('La nueva contraseña debe ser distinta de la actual.')
    setPwSaving(true)
    try {
      await getRepository().changePassword(current, next)
      toast('success', 'Contraseña actualizada.')
      setCurrent('')
      setNext('')
      setRepeat('')
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.')
    } finally {
      setPwSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="TU ACCESO Y EL CONTRATO"
        title="Cuenta"
        subtitle="Tus datos de acceso y las reglas que la app aplica al contrato del Vectra KLN989."
      />

      <div className="account-grid">
        <div className="account-main">
          <Card className="panel account-profile">
            <div className="account-identity">
              <div className="avatar avatar-xl">{initials(profile.displayName)}</div>
              <div>
                <h2 className="account-name">{profile.displayName}</h2>
                <div className="account-handle">@{profile.username}</div>
                <span className={isOwner ? 'role-badge role-owner' : 'role-badge role-driver'}>
                  {isOwner ? 'Dueño · administrador' : 'Conductor · solo lectura'}
                </span>
              </div>
            </div>
            <p className="account-copy">
              {isOwner
                ? 'Como dueño podés cargar pagos, editar peajes y ajustes, actualizar UF y tasas de mora.'
                : 'Tu usuario puede ver las semanas, los pagos registrados y el saldo. No puede modificar datos.'}
            </p>
            <div className="account-actions">
              <Button variant="secondary" onClick={() => void signOut()}>
                <LogOut size={16} aria-hidden="true" /> Cerrar sesión
              </Button>
            </div>
          </Card>

          <Card className="panel">
            <div className="panel-head">
              <div>
                <div className="card-kicker">SEGURIDAD</div>
                <h3>Cambiar contraseña</h3>
              </div>
              <ShieldCheck size={19} aria-hidden="true" className="muted-icon" />
            </div>

            {demo ? (
              <div className="callout callout-info">
                Estás en <strong>modo demostración</strong>: los usuarios son locales (walter / demo y jonathan / demo)
                y no se puede cambiar la contraseña.
              </div>
            ) : (
              <form className="stack-sm" onSubmit={changePassword}>
                <div className="form-grid-2">
                  <Field label="Contraseña actual" htmlFor="pw-current">
                    <TextInput
                      id="pw-current"
                      type="password"
                      autoComplete="current-password"
                      value={current}
                      onChange={(e) => setCurrent(e.target.value)}
                    />
                  </Field>
                  <div />
                  <Field label="Nueva contraseña" htmlFor="pw-next" hint="Mínimo 8 caracteres.">
                    <TextInput
                      id="pw-next"
                      type="password"
                      autoComplete="new-password"
                      value={next}
                      onChange={(e) => setNext(e.target.value)}
                    />
                  </Field>
                  <Field label="Repetir la nueva contraseña" htmlFor="pw-repeat">
                    <TextInput
                      id="pw-repeat"
                      type="password"
                      autoComplete="new-password"
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value)}
                    />
                  </Field>
                </div>
                {pwError ? <ErrorNote>{pwError}</ErrorNote> : null}
                <div>
                  <Button type="submit" loading={pwSaving}>
                    Actualizar contraseña
                  </Button>
                </div>
              </form>
            )}
          </Card>

          <Card className="panel">
            <div className="panel-head">
              <div>
                <div className="card-kicker">CÓMO SE CALCULA</div>
                <h3>Ayuda rápida</h3>
              </div>
            </div>
            <details className="help-item">
              <summary>Alquiler semanal y Unidad Fija</summary>
              <p>
                El alquiler es el equivalente en pesos a <strong>{formatNumber(Number(contract.weeklyUfUnits), 0)} UF</strong> al
                valor vigente del jueves en que empieza cada semana. La UF se actualiza por bimestre (1/1, 1/3, 1/5, 1/7,
                1/9 y 1/11) y la carga el dueño en Tarifas. Si falta el valor de un bimestre, esas semanas quedan
                «a confirmar» y no se suman al total.
              </p>
            </details>
            <details className="help-item">
              <summary>Vencimiento e intereses por mora</summary>
              <p>
                El alquiler y la cuota del plan se pagan por adelantado, a más tardar el primer día de la semana
                (jueves). Si hay atraso, desde el día siguiente corre un interés simple diario sobre el capital
                pendiente, equivalente al <strong>doble</strong> de la Tasa Activa Cartera General (Préstamos) del Banco
                Nación: base 365 si la tasa es anual o base 30 si es mensual. Con más de 7 días de atraso el locador
                puede suspender el uso; con más de 14, resolver el contrato.
              </p>
            </details>
            <details className="help-item">
              <summary>Plan de deuda reconocida</summary>
              <p>
                La deuda de ${formatNumber(debtTotal, 0)} se paga en 1 cuota de {formatARS(contract.debtFirstInstallment)} y{' '}
                {contract.debtRegularCount} cuotas semanales de {formatARS(contract.debtRegularInstallment)}, además del
                alquiler corriente. Si se dejan de pagar dos cuotas consecutivas o alternadas, la totalidad del saldo
                se hace exigible de inmediato.
              </p>
            </details>
            <details className="help-item">
              <summary>Peajes, cargos y descuentos</summary>
              <p>
                Los <strong>peajes</strong> y <strong>otros cargos</strong> suman a la semana. Los{' '}
                <strong>descuentos</strong> restan. Si el vehículo queda inmovilizado más de 48 horas por una causa a
                cargo del locador, no se devenga el alquiler de esos días: el descuento sugerido es alquiler ÷ 7 ×
                días.
              </p>
            </details>
            <details className="help-item">
              <summary>Imputación de pagos</summary>
              <p>
                Cuando se registra un pago, se aplica a la semana pendiente más antigua: primero al interés devengado
                y después al capital. Un mismo pago puede cubrir varias semanas. Si sobra, queda como pago adelantado
                o saldo a favor para las obligaciones siguientes.
              </p>
            </details>
          </Card>
        </div>

        <aside className="account-side">
          <Card className="panel contract-card">
            <div className="card-kicker">CONTRATO VIGENTE</div>
            <h3>{contract.title}</h3>
            <p className="contract-note">{contract.notes}</p>
            <dl className="contract-facts">
              <div>
                <dt>Inicio</dt>
                <dd>{formatLongDate(contract.startDate)}</dd>
              </div>
              <div>
                <dt>Plazo</dt>
                <dd>{contract.termMonths} meses · se renueva salvo preaviso de 30 días</dd>
              </div>
              <div>
                <dt>Periodicidad</dt>
                <dd>Semanal · de jueves a miércoles</dd>
              </div>
              <div>
                <dt>Alquiler</dt>
                <dd>{formatNumber(Number(contract.weeklyUfUnits), 0)} UF por semana</dd>
              </div>
              <div>
                <dt>Deuda reconocida</dt>
                <dd>{formatARS(debtTotal)}</dd>
              </div>
              <div>
                <dt>Plan</dt>
                <dd>
                  1 × {formatARS(contract.debtFirstInstallment)} + {contract.debtRegularCount} ×{' '}
                  {formatARS(contract.debtRegularInstallment)}
                </dd>
              </div>
            </dl>
            <p className="panel-footnote">
              Datos tomados del Contrato de locación de automotor y reconocimiento de deuda del 26/11/2026. Las reglas
              se aplican en el cálculo y no se editan desde la app.
            </p>
          </Card>
        </aside>
      </div>
    </>
  )
}
