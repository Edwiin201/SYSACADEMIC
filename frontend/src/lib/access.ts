import type { User } from '../context/AuthContext'

export type RoleCode = 'SUPERADMIN' | 'ADMIN_INSTITUCION' | 'DOCENTE' | 'APODERADO' | 'ESTUDIANTE'

export const ROLE_META: Record<RoleCode, { label: string; scope: string; description: string }> = {
  SUPERADMIN: { label: 'Superadministrador', scope: 'Global · Multiinstitución', description: 'Configura instituciones y supervisa toda la plataforma.' },
  ADMIN_INSTITUCION: { label: 'Administrador institucional', scope: 'Una institución', description: 'Gestiona la operación académica y administrativa de su institución.' },
  DOCENTE: { label: 'Docente', scope: 'Clases asignadas', description: 'Registra evaluaciones, notas y asistencia de sus cursos.' },
  APODERADO: { label: 'Apoderado', scope: 'Estudiantes vinculados', description: 'Consulta el avance académico y la asistencia de sus representados.' },
  ESTUDIANTE: { label: 'Estudiante', scope: 'Cuenta personal', description: 'Consulta su información académica, notas y asistencia.' },
}

export function getRoleCode(user: User | null): RoleCode {
  if (user?.role_code && user.role_code in ROLE_META) return user.role_code as RoleCode
  if (user?.role === 'docente') return 'DOCENTE'
  if (user?.role === 'representante') return 'APODERADO'
  if (user?.role === 'estudiante') return 'ESTUDIANTE'
  if (user?.permisos?.includes('instituciones:crear')) return 'SUPERADMIN'
  return 'ADMIN_INSTITUCION'
}

export function hasAnyPermission(user: User | null, permissions?: string[]) {
  if (!permissions?.length) return true
  if (!user) return false
  const role = getRoleCode(user)
  if (role === 'SUPERADMIN') return true
  return permissions.some((permission) => user.permisos?.includes(permission))
}

/**
 * True si el usuario tiene facultades administrativas (aunque sea de solo una
 * institución). Reemplaza los chequeos legacy `user?.role === 'admin'`: los
 * roles SUPERADMIN y ADMIN_INSTITUCION conservaban ese string solo por
 * compatibilidad con el frontend.
 */
export function hasAdminRole(user: User | null): boolean {
  const role = getRoleCode(user)
  return role === 'SUPERADMIN' || role === 'ADMIN_INSTITUCION'
}
