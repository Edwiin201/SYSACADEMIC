import { Link, Outlet, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const MODULES = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/institucion', label: 'Institución' },
  { to: '/academico', label: 'Académico' },
  { to: '/docentes', label: 'Docentes', adminOnly: true },
  { to: '/estudiantes', label: 'Estudiantes' },
  { to: '/notas', label: 'Notas' },
  { to: '/asistencia', label: 'Asistencia' },
  { to: '/horarios', label: 'Horarios' },
  { to: '/pagos', label: 'Pagos' },
  { to: '/usuarios', label: 'Usuarios', adminOnly: true },
]

export default function Layout() {
  const { user, logout } = useAuth()
  const visible = MODULES.filter((m) => !m.adminOnly || user?.role === 'admin')

  return (
    <div className="layout">
      <header className="navbar">
        <Link to="/" className="brand">
          🎓 SYSACADEMIC
        </Link>
        <nav>
          {visible.map((m) => (
            <NavLink
              key={m.to}
              to={m.to}
              end={m.end}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              {m.label}
            </NavLink>
          ))}
        </nav>
        <div className="user-box">
          <span className="user-name">{user?.full_name}</span>
          <span className="user-role">{user?.role}</span>
          <button className="btn btn-ghost" onClick={logout}>
            Salir
          </button>
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}