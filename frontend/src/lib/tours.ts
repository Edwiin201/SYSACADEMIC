import type { IconName } from '../components/Icon'
import type { RoleCode } from './access'

export interface TourStep {
  /** Selector CSS del elemento que queda iluminado (el resto se atenúa). */
  element: string
  title: string
  desc: string
  /** Lado del globo explicativo respecto al elemento iluminado. */
  side?: 'top' | 'right' | 'bottom' | 'left'
  /** Selector a "pulsar" (clic programático) al entrar al paso: cambiar de pestaña, etc. */
  activate?: string
  /** Cuánto esperar (ms) a que aparezca el elemento antes de pasar al siguiente paso. */
  waitFor?: number
}

export interface TourDef {
  id: string
  title: string
  summary: string
  /** Etiqueta del módulo destino, para la tarjeta de ayuda. */
  module: string
  icon: IconName
  route: string
  /** Roles que pueden ejecutar esta guía. */
  roles: RoleCode[]
  steps: TourStep[]
}

/**
 * Catálogo de recorridos guiados (tour con spotlight). Los selectores usan las
 * clases estables del sistema (.module-page, .tabs, .toolbar, .filter-bar…)
 * para que las guías no se rompan con cambios de contenido.
 */
export const TOURS: TourDef[] = [
  {
    id: 'bienvenida',
    title: 'Recorrido de bienvenida',
    summary: 'Conoce el menú, tu sesión, los indicadores del Resumen y dónde encontrar estas guías.',
    module: 'Panel',
    icon: 'sparkles',
    route: '/',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION', 'DOCENTE', 'APODERADO', 'ESTUDIANTE'],
    steps: [
      {
        element: '.sidebar-nav',
        side: 'right',
        title: 'Tu menú principal',
        desc: 'Desde aquí entras a cada módulo del sistema. Solo aparecen los módulos que tu rol puede usar: si no ves algo, es que no te corresponde.',
      },
      {
        element: '.sidebar-user',
        side: 'right',
        title: 'Tu sesión',
        desc: 'Tu nombre, tu rol y el botón para cerrar sesión. Recuerda salir cuando termines, sobre todo en equipos compartidos.',
      },
      {
        element: '.topbar-actions',
        side: 'left',
        title: 'Barra superior',
        desc: 'Confirma que tu sesión está activa. Los superadministradores además eligen aquí la institución que quieren administrar.',
      },
      {
        element: '.stats-grid',
        side: 'top',
        waitFor: 2000,
        title: 'Indicadores del Resumen',
        desc: 'El panel concentra los números clave (matrículas, promedios, asistencia) y los accesos rápidos a cada módulo de tu rol.',
      },
      {
        element: '.sidebar-nav a[href="/ayuda"]',
        side: 'right',
        title: '¿Sigues con dudas?',
        desc: 'Entra a <strong>Ayuda</strong>: ahí viven estas guías y puedes volver a ejecutarlas las veces que quieras. ¡Este fue el último paso!',
      },
    ],
  },
  {
    id: 'docentes',
    title: 'Crear y administrar docentes',
    summary: 'Registra un profesor nuevo, actualiza sus datos o retíralo de la planta docente.',
    module: 'Docentes',
    icon: 'teacher',
    route: '/docentes',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Gestión de docentes',
        desc: 'Aquí está toda la planta docente de tu institución: datos profesionales, contacto y usuario de acceso al sistema.',
      },
      {
        element: '.module-page .toolbar .btn-primary',
        side: 'left',
        title: 'Crear docente',
        desc: 'Para agregar un profesor nuevo haz clic en este botón. Completas nombre, documento, especialidad y correo; el sistema genera además su usuario de acceso.',
      },
      {
        element: '.module-page .card.panel table',
        side: 'top',
        waitFor: 2500,
        title: 'Tabla de docentes',
        desc: 'Cada fila resume un docente: código, especialidad, usuario y correo. Usa <strong>Editar</strong> para actualizarlo o <strong>Eliminar</strong> para darlo de baja (siempre con confirmación).',
      },
    ],
  },
  {
    id: 'matriculas',
    title: 'Matricular a un estudiante',
    summary: 'Inscribe estudiantes en un periodo, revisa matrículas, apoderados y expedientes de egreso.',
    module: 'Estudiantes',
    icon: 'students',
    route: '/estudiantes',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Estudiantes y matrícula',
        desc: 'Este módulo maneja todo el ciclo del estudiante: expedientes, matrículas, apoderados, lista de espera y egresos.',
      },
      {
        element: '.tabs',
        activate: '.tabs button:nth-child(2)',
        title: 'Cinco pestañas',
        desc: 'Estudiantes, Matrículas, Apoderados, Lista de espera y Expedientes de egreso. Estamos entrando a la pestaña <strong>Matrículas</strong>.',
      },
      {
        element: '.module-page .toolbar .btn-primary',
        side: 'left',
        waitFor: 3000,
        title: 'Nueva matrícula',
        desc: 'Aquí inscribes a un estudiante: eliges periodo, programa, grado, sección y turno. El sistema valida los cupos y la coherencia de grados antes de guardar.',
      },
      {
        element: '.module-page .panel > table',
        side: 'top',
        waitFor: 3000,
        title: 'Matrículas registradas',
        desc: 'Cada fila es una matrícula con su estado. Desde ahí cambias sección o estado (activo, retirado…) o anulas la matrícula.',
      },
    ],
  },
  {
    id: 'notas',
    title: 'Registrar notas de un curso',
    summary: 'Carga las calificaciones por materia y consulta promedios y estados calculados.',
    module: 'Notas',
    icon: 'grades',
    route: '/notas',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION', 'DOCENTE'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Notas y calificaciones',
        desc: 'Aquí se registran las evaluaciones por curso y se consultan promedios calculados según la ponderación de cada evaluación.',
      },
      {
        element: '.tabs',
        title: 'Dos vistas',
        desc: 'La pestaña <strong>Notas</strong> es para calificar un curso; <strong>Evaluaciones y pesos</strong> sirve para crear evaluaciones y definir cuánto pesa cada una.',
      },
      {
        element: '.card.form-grid',
        title: 'Filtros del curso',
        desc: 'Elige periodo, programa, grado, sección y materia. Al seleccionar un curso con matrículas activas aparece la lista de estudiantes.',
      },
      {
        element: '.module-page section.panel',
        side: 'top',
        waitFor: 2500,
        title: 'Registro de notas',
        desc: 'Escribe Nota 1, 2, 3 y Nota final en cada fila: el promedio, el estado (Aprobado/Rechazado) y la nota máxima de la escala se calculan automáticamente.',
      },
      {
        element: '.module-page section.panel .toolbar .btn-primary',
        side: 'left',
        waitFor: 1500,
        title: 'Guardar',
        desc: 'Cuando termines, pulsa <strong>Guardar notas</strong>. Si no ves el botón es porque el curso no tiene estudiantes cargados o no tienes permiso de edición.',
      },
    ],
  },
  {
    id: 'asistencia',
    title: 'Registrar asistencia diaria',
    summary: 'Marca presente, tardanza, falta o justificado por estudiante y revisa el historial.',
    module: 'Asistencia',
    icon: 'attendance',
    route: '/asistencia',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION', 'DOCENTE'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Asistencia',
        desc: 'Aquí se registra y consulta la asistencia diaria de los estudiantes curso por curso.',
      },
      {
        element: '.card.form-grid',
        title: 'Elige el curso',
        desc: 'Con los filtros (periodo, programa, grado y sección) seleccionas el curso sobre el que quieres trabajar.',
      },
      {
        element: '.module-page .toolbar .btn-primary',
        side: 'left',
        waitFor: 2000,
        title: 'Registrar asistencia',
        desc: 'Haz clic para abrir la jornada del día: marcas <strong>Presente</strong>, <strong>Tardanza</strong>, <strong>Falta</strong> o <strong>Justificado</strong> por estudiante y guardas.',
      },
      {
        element: '.module-page .card.panel',
        side: 'top',
        waitFor: 2500,
        title: 'Historial de jornadas',
        desc: 'Aquí quedan las asistencias registradas con su fecha, curso y porcentaje, para revisar el seguimiento de cualquier grupo.',
      },
    ],
  },
  {
    id: 'pagos',
    title: 'Cobrar y registrar pagos',
    summary: 'Genera cobros en masa, registra pagos puntuales y controla la cartera pendiente.',
    module: 'Pagos y cobros',
    icon: 'payments',
    route: '/pagos',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Pagos y cobros',
        desc: 'Administra conceptos de pago, obligaciones, abonos, becas y el historial de operaciones.',
      },
      {
        element: '.tabs',
        title: 'Cuatro pestañas',
        desc: '<strong>Cobros y pagos</strong> (cartera), <strong>Conceptos</strong> (tipos de cargo), <strong>Historial</strong> de operaciones y <strong>Becas y convenios</strong>.',
      },
      {
        element: '.finance-summary',
        title: 'Resumen de cobranza',
        desc: 'Los tres indicadores muestran lo emitido, lo recaudado y el saldo pendiente con los filtros aplicados.',
      },
      {
        element: '.module-page .toolbar',
        title: 'Registrar o generar',
        desc: '<strong>Generar en masa</strong> crea obligaciones para todas las matrículas de un periodo; <strong>Registrar cobro</strong> atiende un caso puntual.',
      },
      {
        element: '.module-page .panel > table',
        side: 'top',
        waitFor: 2500,
        title: 'Cartera de cobros',
        desc: 'Cada fila es una obligación con su monto, abonado, saldo y estado. Desde ahí registras abonos, editas o anulas.',
      },
    ],
  },
  {
    id: 'solicitudes-admin',
    title: 'Atender solicitudes y trámites',
    summary: 'Aprueba, rechaza y entrega trámites; configura los tipos de trámite de tu institución.',
    module: 'Solicitudes',
    icon: 'file',
    route: '/solicitudes',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Solicitudes',
        desc: 'Mesa de ayuda académica: aquí se atienden los trámites que los estudiantes solicitan (constancias, carnés, grados…).',
      },
      {
        element: '.tabs',
        title: 'Dos vistas',
        desc: '<strong>Solicitudes</strong> para atender pedidos y <strong>Tipos de trámite</strong> para configurar el catálogo que ofrece tu institución.',
      },
      {
        element: '.module-page .toolbar .btn-primary',
        side: 'left',
        title: 'Registrar solicitud',
        desc: 'Permite anotar un trámite en nombre de un estudiante (mesa de ayuda o secretaría) cuando el pedido llega presencial o por teléfono.',
      },
      {
        element: '.filter-bar',
        title: 'Filtros',
        desc: 'Filtra por estado (Pendiente, Aprobada, Entregada…) o por tipo de trámite para encontrar rápido lo que buscas.',
      },
      {
        element: '.module-page .card.panel table tbody tr',
        side: 'top',
        waitFor: 3000,
        title: 'Atender cada solicitud',
        desc: 'En cada fila: <strong>Aprobar</strong> o <strong>Rechazar</strong> con un mensaje. Al aprobar aparecen <strong>Entregar</strong> y <strong>Constancia</strong> (imprimible con folio). Mientras esté pendiente, el estudiante puede cancelarla.',
      },
    ],
  },
  {
    id: 'solicitudes-estudiante',
    title: 'Solicitar un trámite',
    summary: 'Pide constancias, carnés y otros trámites; sigue su estado y descarga la constancia.',
    module: 'Solicitudes',
    icon: 'file',
    route: '/solicitudes',
    roles: ['ESTUDIANTE'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Tus solicitudes',
        desc: 'Aquí pides tus trámites académicos y sigues su avance: constancias, carnés, transferencias y más.',
      },
      {
        element: '.module-page .toolbar .btn-primary',
        side: 'left',
        title: 'Nueva solicitud',
        desc: 'Haz clic, elige el tipo de trámite, escribe el motivo y envía. Tu solicitud nacerá en estado <strong>Pendiente</strong>.',
      },
      {
        element: '.filter-bar',
        title: 'Seguimiento',
        desc: 'El estado avanza así: Pendiente → Aprobada → Entregada (o Rechazada/Cancelada). Con los filtros ves solo lo que te interesa.',
      },
      {
        element: '.module-page .card.panel table tbody tr',
        side: 'top',
        waitFor: 3000,
        title: 'Acciones por solicitud',
        desc: 'Si está aprobada verás <strong>Constancia</strong> para imprimirla; si está pendiente, puedes cancelarla desde la fila.',
      },
    ],
  },
  {
    id: 'reportes',
    title: 'Consultar reportes y exportar',
    summary: 'Recorre las pestañas de indicadores, aplica filtros e imprime o exporta a CSV.',
    module: 'Reportes',
    icon: 'chart',
    route: '/reportes',
    roles: ['SUPERADMIN', 'ADMIN_INSTITUCION', 'DOCENTE'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Reportes',
        desc: 'Cada pestaña concentra un reporte con listados e indicadores, listos para imprimir o exportar (el docente solo ve sus cursos).',
      },
      {
        element: '.tabs',
        title: 'Elige el reporte',
        desc: 'Resumen, Matrículas, Notas, Asistencia, Cobros y Solicitudes; el superadmin además ve el comparativo de instituciones.',
      },
      {
        element: '.filter-bar',
        title: 'Filtros',
        desc: 'Afina los datos con período, programa, grado o fechas y pulsa <strong>Actualizar</strong>: los indicadores y la tabla se recalculan al instante.',
      },
      {
        element: '.module-page .toolbar',
        title: 'Imprimir y exportar',
        desc: '<strong>Imprimir</strong> abre una ventana lista para papel y <strong>Exportar CSV</strong> descarga la tabla para Excel. Los permisos aplican también aquí: cada rol solo ve sus datos.',
      },
    ],
  },
  {
    id: 'mis-notas',
    title: 'Revisar mis calificaciones',
    summary: 'Consulta tus notas por curso, promedios y estado desde tu cuenta de estudiante.',
    module: 'Notas',
    icon: 'grades',
    route: '/notas',
    roles: ['ESTUDIANTE'],
    steps: [
      {
        element: '.module-page-header',
        title: 'Mis calificaciones',
        desc: 'Aquí ves tus notas por curso del periodo seleccionado. Esta información es privada de tu cuenta.',
      },
      {
        element: '.card.form-grid',
        title: 'Cambia de periodo o programa',
        desc: 'Usa los filtros para revisar otros cursos o periodos donde te has matriculado.',
      },
      {
        element: '.module-page section.panel',
        side: 'top',
        waitFor: 2500,
        title: 'Tus notas',
        desc: 'Cada fila es un curso con tus Nota 1-3, nota final, promedio y estado. Si aún no hay evaluaciones, aparecerán aquí cuando tu docente registre las notas.',
      },
    ],
  },
]

/** Guías disponibles para un rol. */
export function toursForRole(role: RoleCode): TourDef[] {
  return TOURS.filter((tour) => tour.roles.includes(role))
}
