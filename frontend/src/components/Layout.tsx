import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, ROLE_META } from '../lib/access'
import { getInstitutionType, INSTITUCION_META, type InstitutionInfo } from '../lib/institution'
import { visibleModules } from '../lib/modules'
import Icon from './Icon'
import WelcomePrompt from './WelcomePrompt'
import api from '../services/api'

export default function Layout() {
  const { user, logout, institution } = useAuth()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const visible = visibleModules(user)
  const roleCode = getRoleCode(user)
  const isSuper = roleCode === 'SUPERADMIN'
  const [institutions, setInstitutions] = useState<InstitutionInfo[]>([])
  useEffect(() => {
    if (!isSuper) {
      setInstitutions([])
      return
    }
    api
      .get<InstitutionInfo[]>('/institutions')
      .then((res) => setInstitutions(res.data))
      .catch(() => setInstitutions([]))
  }, [isSuper])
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
            {isSuper && (
              <select
                className="inst-switcher"
                aria-label="Institución activa"
                value={institution?.id ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value
                  if (nextId) {
                    localStorage.setItem('active_institution_id', nextId)
                    window.location.reload()
                  }
                }}
              >
                {institutions.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.name}
                    {inst.acronym ? ` · ${inst.acronym}` : ''}
                  </option>
                ))}
              </select>
            )}
            {tipoMeta && institution && <span className={`inst-chip topbar-chip tipo-${tipo}`} title={institution.name}><Icon name="building" size={15}/>{tipoMeta.label}<em>{institution.acronym || institution.name}</em></span>}
            <span className="api-status"><i /> Sesión activa</span>
          </div>
        </header>
        <main className="content"><Outlet /></main>
        <footer className="app-footer">
          <div className="app-footer-brand">
            <span className="app-footer-mark"><Icon name="shield" size={14} /></span>
            <span><strong>SYS ACADEMIC</strong><small>{tipoMeta?.label ?? 'Gestión educativa'}</small></span>
          </div>
          <p>© {new Date().getFullYear()} SYS ACADEMIC · Gestión académica integral · Todos los derechos reservados</p>
        </footer>
      </div>
      <WelcomePrompt />
    </div>
  )
}
