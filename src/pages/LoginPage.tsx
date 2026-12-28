import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'
import { Brand } from '../components/Layout'
import { Button, ErrorNote, Field, TextInput } from '../components/ui'
import { useApp } from '../state/AppContext'

export function LoginPage() {
  const { signIn, authBusy, demo } = useApp()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!username.trim() || !password) {
      setError('Ingresá tu usuario y tu contraseña.')
      return
    }
    try {
      await signIn(username, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    }
  }

  async function demoLogin(user: string) {
    setError(null)
    setUsername(user)
    setPassword('demo')
    try {
      await signIn(user, 'demo')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar la demo.')
    }
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <Brand />
        <div className="login-hero-inner">
          <div className="login-kicker">CONTRATO DE LOCACIÓN · 26 NOV 2026</div>
          <h1>
            El alquiler,
            <br />
            <em>en orden.</em>
          </h1>
          <p>
            Cada semana, cada pago y cada peso claro. La gestión del Chevrolet Vectra KLN989 en un solo lugar,
            también desde el celular.
          </p>
        </div>
        <div className="login-facts">
          <div>
            <span>110 UF</span>
            <small>de alquiler semanal</small>
          </div>
          <div>
            <span>27 cuotas</span>
            <small>de deuda reconocida</small>
          </div>
          <div>
            <span>2 perfiles</span>
            <small>dueño y conductor</small>
          </div>
        </div>
        <div className="login-hero-ring" aria-hidden="true" />
        <div className="login-hero-ring login-hero-ring-2" aria-hidden="true" />
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-card-eyebrow">ACCESO PRIVADO</div>
          <h2>Ingresá a tu cuenta</h2>
          <p className="login-sub">Usá el usuario y la contraseña que te entregó el dueño del vehículo.</p>

          <form className="login-form" onSubmit={submit} noValidate>
            <Field label="Usuario" htmlFor="login-user">
              <div className="input-icon-wrap">
                <UserRound size={18} aria-hidden="true" />
                <TextInput
                  id="login-user"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Ej.: walter"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoFocus
                />
              </div>
            </Field>

            <Field label="Contraseña" htmlFor="login-password">
              <div className="input-icon-wrap">
                <LockKeyhole size={18} aria-hidden="true" />
                <TextInput
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </Field>

            {error ? <ErrorNote>{error}</ErrorNote> : null}

            <Button type="submit" size="lg" block loading={authBusy}>
              Ingresar
              {!authBusy ? <ArrowRight size={18} aria-hidden="true" /> : null}
            </Button>
          </form>

          <p className="login-help">
            ¿No tenés acceso? Pedile al dueño que te cree el usuario o restablezca tu contraseña.
          </p>

          {demo ? (
            <div className="login-demo">
              <div className="login-demo-title">Modo demostración</div>
              <p>Probá los dos perfiles. Los cambios se guardan sólo en este navegador.</p>
              <div className="login-demo-actions">
                <Button variant="secondary" onClick={() => void demoLogin('walter')} disabled={authBusy}>
                  Entrar como dueño
                </Button>
                <Button variant="secondary" onClick={() => void demoLogin('jonathan')} disabled={authBusy}>
                  Entrar como conductor
                </Button>
              </div>
              <div className="login-demo-creds">walter / demo · jonathan / demo</div>
            </div>
          ) : null}
        </div>
        <footer className="login-footer">Alquiler Vectra · KLN989 · Gestión del contrato</footer>
      </section>
    </div>
  )
}
