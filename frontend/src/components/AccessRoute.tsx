import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { hasAnyPermission } from '../lib/access'
import Icon from './Icon'

export default function AccessRoute({ anyOf, children }: { anyOf: string[]; children: ReactNode }) {
  const { user } = useAuth()
  if (hasAnyPermission(user, anyOf)) return children
  return (
    <section className="access-denied">
      <span><Icon name="shield" size={30} /></span>
      <h1>Acceso restringido</h1>
      <p>Tu rol no tiene permisos para ingresar a este módulo.</p>
      <Link to="/" className="btn btn-primary">Volver al resumen</Link>
    </section>
  )
}
