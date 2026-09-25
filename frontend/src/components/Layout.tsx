import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, hasAnyPermission, ROLE_META } from '../lib/access'
import { getInstitutionType, INSTITUCION_META } from '../lib/institution'
import Icon from './Icon'

const MODULES = [
  { to: '/', label: 'Resumen', icon: 'home' as const, end: true, permissions: [] },
  { to: '/institucion', label: 'Institución', icon: 'building' as const, permissions: ['instituciones:editar', 'instituciones:supervisar'] },
  { to: '/academico', label: 'Gestión académica', icon: 'book' as const, permissions: ['periodos:gestionar', 'cursos:gestionar', 'salones:gestionar'] },
  { to: '/docentes', label: 'Docentes', icon: 'teacher' as const, permissions: ['docentes:gestionar'] },
  { to: '/estudiantes', label: 'Estudiantes', icon: 'students' as const, permissions: ['estudiantes:gestionar', 'matriculas:gestionar'] },
  { to: '/notas', label: 'Notas', icon: 'grades' as const, permissions: ['notas:consultar', 'notas:registrar'] },
  { to: '/asistencia', label: 'Asistencia', icon: 'attendance' as const, permissions: ['asistencia:consultar', 'asistencia:registrar'] },
  { to: '/horarios', label: 'Horarios', icon: 'calendar' as const, permissions: ['horarios:gestionar'] },
  { to: '/pagos', label: 'Pagos y cobros', icon: 'payments' as const, permissions: ['finanzas:gestionar'] },
  { to: '/usuarios', label: 'Usuarios y roles', icon: 'users' as const, permissions: ['usuarios:gestionar'] },
]

export default function Layout() {
  const { user, logout, institution } = useAuth()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const visible = MODULES.filter((module) => hasAnyPermission(user, module.permissions))
  const roleCode = getRoleCode(user)
  const tipo = getInstitutionType(institution)
  const tipoMeta = tipo ? INSTITUCION_META[tipo] : null
  const current = visible.find((module) => module.to === location.pathname)?.label ?? 'SYSACADEMIC'
  const initials = user?.full_name?.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'SA'

  return (
    <div className={`app-shell ${tipo ? `theme-${tipo}` : ''}`}>
      <aside className={`sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <Link to="/" className="sidebar-brand" onClick={() => setSidebarOpen(false)}>
          <span className="brand-mark"><Icon name="shield" size={21}/></span>
          <span><strong>SYS ACADEMIC</strong><small>{tipoMeta?.label ?? 'Gestión educativa'}</small></span>
        </Link>
        <div className="sidebar-section-label">Plataforma</div>
        <nav className="sidebar-nav" aria-label="Navegación principal">
          {visible.map((module) => (
            <NavLink key={module.to} to={module.to} end={module.end} onClick={() => setSidebarOpen(false)} className={({ isActive }) => isActive ? 'active' : ''}>
              <Icon name={module.icon} size={19} /><span>{module.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-support"><Icon name="shield" size={22} /><div><strong>Sesión protegida</strong><small>Conexión cifrada con la API</small></div></div>
        <div className="sidebar-user">
          <span className="avatar">{initials}</span>
          <span className="sidebar-user-copy"><strong>{user?.full_name}</strong><small>{ROLE_META[roleCode].label}</small></span>
          <button className="icon-button" onClick={logout} title="Cerrar sesión" aria-label="Cerrar sesión"><Icon name="logout" size={18} /></button>
        </div>
      </aside>
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setSidebarOpen(false)} />}
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setSidebarOpen(true)} aria-label="Abrir menú"><Icon name="menu" /></button>
            <div><span className="eyebrow">Panel de control</span><strong>{current}</strong></div>
          </div>
          <div className="topbar-actions">
            {tipoMeta && institution && <span className={`inst-chip topbar-chip tipo-${tipo}`} title={institution.name}><Icon name="building" size={15}/>{tipoMeta.label}<em>{institution.acronym || institution.name}</em></span>}
            <span className="api-status"><i /> Sesión activa</span>
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  )
}
