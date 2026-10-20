import type { User } from '../context/AuthContext'
import type { IconName } from '../components/Icon'
import { hasAnyPermission } from './access'

export interface ModuleDef {
  to: string
  label: string
  desc: string
  icon: IconName
  tone: string
  /** Solo usada por la navegación: activa el enlace únicamente con ruta exacta. */
  end?: boolean
  permissions: string[]
}

/**
 * Registro único de módulos del sistema. Alimenta tanto el menú lateral
 * (Layout) como la grilla de accesos del Dashboard, para que nunca se
 * desincronicen (rutas, permisos, iconos o etiquetas).
 */
export const MODULES: ModuleDef[] = [
  { to: '/', label: 'Resumen', desc: 'Indicadores y acceso rápido.', icon: 'home', tone: 'slate', end: true, permissions: [] },
  { to: '/institucion', label: 'Institución', desc: 'Periodos, escalas y configuración.', icon: 'building', tone: 'violet', permissions: ['instituciones:editar', 'instituciones:supervisar'] },
  { to: '/academico', label: 'Gestión académica', desc: 'Programas, grados y materias.', icon: 'book', tone: 'blue', permissions: ['periodos:gestionar', 'cursos:gestionar', 'salones:gestionar'] },
  { to: '/docentes', label: 'Docentes', desc: 'Planta docente y especialidades.', icon: 'teacher', tone: 'cyan', permissions: ['docentes:gestionar'] },
  { to: '/estudiantes', label: 'Estudiantes', desc: 'Matrículas y expedientes.', icon: 'students', tone: 'cyan', permissions: ['estudiantes:gestionar', 'matriculas:gestionar'] },
  { to: '/notas', label: 'Notas', desc: 'Evaluaciones y promedios.', icon: 'grades', tone: 'amber', permissions: ['notas:consultar', 'notas:registrar'] },
  { to: '/asistencia', label: 'Asistencia', desc: 'Control diario por clase.', icon: 'attendance', tone: 'green', permissions: ['asistencia:consultar', 'asistencia:registrar'] },
  { to: '/horarios', label: 'Horarios', desc: 'Clases, aulas y docentes.', icon: 'calendar', tone: 'pink', permissions: ['horarios:gestionar'] },
  { to: '/pagos', label: 'Pagos y cobros', desc: 'Cartera y movimientos.', icon: 'payments', tone: 'indigo', permissions: ['finanzas:gestionar'] },
  { to: '/solicitudes', label: 'Solicitudes', desc: 'Trámites, constancias y carnés.', icon: 'file', tone: 'rose', permissions: ['solicitudes:gestionar', 'solicitudes:crear'] },
  { to: '/reportes', label: 'Reportes', desc: 'Indicadores, listados y estadísticas.', icon: 'chart', tone: 'amber', permissions: ['reportes:consultar'] },
  { to: '/usuarios', label: 'Usuarios y roles', desc: 'Accesos y permisos.', icon: 'users', tone: 'slate', permissions: ['usuarios:gestionar'] },
  { to: '/ayuda', label: 'Ayuda', desc: 'Guías interactivas paso a paso.', icon: 'help', tone: 'violet', end: true, permissions: [] },
]

/** Módulos visibles según los permisos RBAC del usuario. */
export function visibleModules(user: User | null): ModuleDef[] {
  return MODULES.filter((module) => hasAnyPermission(user, module.permissions))
}