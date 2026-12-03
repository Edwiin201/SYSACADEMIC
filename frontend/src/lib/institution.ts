/**
 * Meta-información del tipo de institución (colegio / universidad).
 *
 * Cada tipo condiciona la "etiqueta" visible en toda la plataforma y el
 * tema visual del panel. La universidad no maneja el rol de apoderado.
 */
export type InstitutionType = 'colegio' | 'universidad'

export interface InstitutionInfo {
  id: number
  name: string
  type: InstitutionType
  acronym: string | null
}

export const INSTITUCION_META: Record<
  InstitutionType,
  { label: string; short: string; description: string }
> = {
  colegio: {
    label: 'Colegio',
    short: 'COLEGIO',
    description: 'Institución de educación básica regular',
  },
  universidad: {
    label: 'Universidad',
    short: 'UNIVERSIDAD',
    description: 'Institución de educación superior',
  },
}

export function getInstitutionType(
  institution: InstitutionInfo | null | undefined,
): InstitutionType | null {
  if (!institution) return null
  return institution.type === 'colegio' ? 'colegio' : 'universidad'
}

/** Tema por defecto cuando la institución aún no se conoce. */
export function themeFor(tipo: InstitutionType | null): InstitutionType {
  return tipo ?? 'colegio'
}