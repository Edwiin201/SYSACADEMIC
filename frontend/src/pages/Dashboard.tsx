import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const MODULES = [
  {
    to: '/institucion',
    icon: '🏛️',
    title: 'Configuración',
    desc: 'Tipo de institución, períodos académicos y escalas de notas.',
    enConstruccion: false,
  },
  {
    to: '/academico',
    icon: '📚',
    title: 'Estructura Académica',
    desc: 'Carreras o niveles, grados, secciones y materias.',
    enConstruccion: false,
  },
  {
    to: '/estudiantes',
    icon: '👩‍🎓',
    title: 'Estudiantes y Matrícula',
    desc: 'Inscripción, matrícula y expediente académico.',
    enConstruccion: false,
  },
  {
    to: '/notas',
    icon: '📝',
    title: 'Notas y Calificaciones',
    desc: 'Escalas configurables, promedios, boletines y actas.',
    enConstruccion: false,
  },
  {
    to: '/asistencia',
    icon: '✅',
    title: 'Asistencia',
    desc: 'Registro diario de asistencia por materia.',
    enConstruccion: false,
  },
  {
    to: '/horarios',
    icon: '🕐',
    title: 'Horarios',
    desc: 'Asignación y consulta de horarios de clase.',
    enConstruccion: false,
  },
  {
    to: '/pagos',
    icon: '💳',
    title: 'Pagos y Cobros',
    desc: 'Conceptos, cartera de cobros y registro de pagos.',
    enConstruccion: false,
  },
  {
    to: '/usuarios',
    icon: '🔐',
    title: 'Usuarios y Permisos',
    desc: 'Cuentas del sistema y asignación de roles.',
    enConstruccion: false,
    adminOnly: true,
  },
]

const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  docente: 'Docente',
  estudiante: 'Estudiante',
  representante: 'Representante',
}

export default function Dashboard() {
  const { user } = useAuth()
  const roleLabel = user ? ROLE_LABEL[user.role] ?? user.role : ''

  return (
    <div>
      <h1>
        ¡Bienvenido, {user?.full_name}!{' '}
        <span className="badge">{roleLabel}</span>
      </h1>
      <p className="muted">
        Este es el panel principal de SYSACADEMIC. Cada módulo del sistema se
        desarrolla de forma independiente.
      </p>

      <div className="grid">
        {MODULES.filter((m) => !m.adminOnly || user?.role === 'admin').map((m) => (
          <Link key={m.to} to={m.to} className="card">
            <div className="card-icon">{m.icon}</div>
            <h3>{m.title}</h3>
            <p className="muted">{m.desc}</p>
            {m.enConstruccion && <span className="badge badge-warn">En desarrollo</span>}
          </Link>
        ))}
      </div>
    </div>
  )
}