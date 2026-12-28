import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { LoaderCircle } from 'lucide-react'
import { Layout } from './components/Layout'
import { ToastStack } from './components/feedback'
import { AccountPage } from './pages/AccountPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { OverviewPage } from './pages/OverviewPage'
import { PaymentsPage } from './pages/PaymentsPage'
import { RatesPage } from './pages/RatesPage'
import { WeekDetailPage } from './pages/WeekDetailPage'
import { WeeksPage } from './pages/WeeksPage'
import { AppProvider, useApp } from './state/AppContext'

function Splash({ label = 'Cargando…' }: { label?: string }) {
  return (
    <div className="splash">
      <div className="splash-plate" aria-hidden="true">
        KLN 989
      </div>
      <div className="splash-title">Alquiler Vectra</div>
      <div className="splash-loading">
        <LoaderCircle className="spin" size={18} aria-hidden="true" />
        {label}
      </div>
    </div>
  )
}

function ConfigError({ message }: { message: string }) {
  return (
    <div className="config-error">
      <div className="config-error-card">
        <div className="splash-plate" aria-hidden="true">
          KLN 989
        </div>
        <div className="eyebrow">CONFIGURACIÓN PENDIENTE</div>
        <h1>Falta conectar la aplicación</h1>
        <p>{message}</p>
        <ol>
          <li>
            Copiá <code>.env.example</code> a <code>.env.local</code>.
          </li>
          <li>
            Completá <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> con los datos de tu proyecto
            Supabase.
          </li>
          <li>Reiniciá el servidor de desarrollo o volvé a construir la app.</li>
        </ol>
        <p className="config-error-note">
          Para ver el diseño sin Supabase, poné <code>VITE_DEMO=true</code> en <code>.env.local</code> y reiniciá.
        </p>
      </div>
    </div>
  )
}

function ProtectedLayout() {
  const { profile } = useApp()
  if (!profile) return <Navigate to="/login" replace />
  return <Layout />
}

function PublicOnly() {
  const { profile } = useApp()
  if (profile) return <Navigate to="/" replace />
  return <LoginPage />
}

function AppRoutes() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/login" element={<PublicOnly />} />
        <Route element={<ProtectedLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="semanas" element={<WeeksPage />} />
          <Route path="semanas/:weekNo" element={<WeekDetailPage />} />
          <Route path="pagos" element={<PaymentsPage />} />
          <Route path="tarifas" element={<RatesPage />} />
          <Route path="analisis" element={<AnalyticsPage />} />
          <Route path="cuenta" element={<AccountPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
      <ToastStack />
    </HashRouter>
  )
}

function AppInner() {
  const { initError, booting, profile, data } = useApp()

  if (initError) return <ConfigError message={initError} />
  if (booting) return <Splash />
  if (profile && !data) return <Splash label="Cargando el contrato…" />
  return <AppRoutes />
}

export default function App() {
  return (
    <AppProvider>
      <AppInner />
    </AppProvider>
  )
}
