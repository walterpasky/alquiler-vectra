import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3,
  CalendarDays,
  CircleUserRound,
  Home,
  LogOut,
  ReceiptText,
  Tags,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useApp } from '../state/AppContext'
import { cx } from './ui'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const OWNER_NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/semanas', label: 'Semanas', icon: CalendarDays },
  { to: '/pagos', label: 'Pagos', icon: Wallet },
  { to: '/tarifas', label: 'Tarifas', icon: Tags },
  { to: '/analisis', label: 'Análisis', icon: BarChart3 },
  { to: '/cuenta', label: 'Cuenta', icon: CircleUserRound },
]

const DRIVER_NAV: NavItem[] = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/semanas', label: 'Semanas', icon: CalendarDays },
  { to: '/pagos', label: 'Pagos', icon: ReceiptText },
  { to: '/cuenta', label: 'Cuenta', icon: CircleUserRound },
]

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={cx('brand', compact && 'brand-compact')} aria-label="Alquiler Vectra, ir al inicio">
      <span className="brand-plate" aria-hidden="true">
        KLN 989
      </span>
      <span className="brand-copy">
        <strong>Alquiler</strong>
        <small>Vectra · contrato</small>
      </span>
    </Link>
  )
}

export function Layout() {
  const { profile, ledger, signOut, demo } = useApp()
  const location = useLocation()
  const isOwner = profile?.role === 'owner'
  const nav = isOwner ? OWNER_NAV : DRIVER_NAV
  const mobileNav = isOwner ? OWNER_NAV.slice(0, 5) : DRIVER_NAV

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [location.pathname])

  if (!profile || !ledger) return null

  const criticalCount = ledger.alerts.filter((a) => a.severity === 'critical').length
  const warningCount = ledger.alerts.filter((a) => a.severity === 'warning').length
  const alertDot = criticalCount > 0 ? 'danger' : warningCount > 0 ? 'warning' : null

  return (
    <div className="app-shell">
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>

      <aside className="sidebar">
        <div className="sidebar-glow" aria-hidden="true" />
        <Brand />
        <div className="sidebar-label">MENÚ</div>
        <nav className="sidebar-nav" aria-label="Navegación principal">
          {nav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cx('nav-link', isActive && 'active')}
              >
                <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
                <span>{item.label}</span>
                {item.to === '/' && alertDot ? (
                  <span className={cx('nav-alert-dot', `dot-${alertDot}`)} aria-label="Hay alertas" />
                ) : null}
              </NavLink>
            )
          })}
        </nav>

        <div className="sidebar-foot">
          {demo ? <div className="sidebar-demo">DEMO LOCAL · sin Supabase</div> : null}
          <div className="sidebar-user">
            <div className="avatar avatar-light">{initials(profile.displayName)}</div>
            <div className="sidebar-user-copy">
              <strong>{profile.displayName}</strong>
              <small>{isOwner ? 'Dueño · administrador' : 'Conductor · solo lectura'}</small>
            </div>
            <button
              type="button"
              className="sidebar-logout"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
              onClick={() => void signOut()}
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      <div className="content-col">
        <header className="mobile-topbar">
          <Brand compact />
          <Link to="/cuenta" className="avatar avatar-link" aria-label="Ir a tu cuenta">
            {initials(profile.displayName)}
          </Link>
        </header>

        {demo ? (
          <div className="demo-strip">
            <strong>Modo demostración</strong> · los cambios se guardan sólo en este navegador.
          </div>
        ) : null}

        <main id="contenido" className="main">
          <div className="page">
            <Outlet />
          </div>
        </main>

        <nav className="mobile-nav" aria-label="Navegación inferior">
          {mobileNav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cx('mobile-nav-link', isActive && 'active')}
              >
                <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
