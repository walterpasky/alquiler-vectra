import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Card } from '../components/ui'

export function NotFoundPage() {
  return (
    <Card className="not-found">
      <div className="not-found-icon" aria-hidden="true">
        <Compass size={28} />
      </div>
      <div className="not-found-code">404</div>
      <h1>Esta página no existe</h1>
      <p>Puede que el enlace esté mal o que la sección ya no esté disponible.</p>
      <Link to="/" className="btn btn-primary btn-md">
        Volver al inicio
      </Link>
    </Card>
  )
}
