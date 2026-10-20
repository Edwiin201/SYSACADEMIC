import { useAuth } from '../context/AuthContext'
import { getRoleCode, ROLE_META } from '../lib/access'
import { toursForRole } from '../lib/tours'
import { useTourRunner } from '../components/GuidedTour'
import PageHeader from '../components/PageHeader'
import Icon from '../components/Icon'

/** Conceptos que conviene conocer antes de usar el sistema. */
const GLOSARIO = [
  {
    term: 'Periodo',
    desc: 'Ciclo lectivo vigente (ej. 2026-II). Todo lo que registres queda dentro del periodo activo de la institución.',
  },
  {
    term: 'Matrícula',
    desc: 'Inscripción de un estudiante a un periodo, programa, grado y sección. Puede estar activa, retirada o anulada.',
  },
  {
    term: 'Sección',
    desc: 'Grupo dentro de un grado (A, B…). Las materias, horarios y notas se organizan por sección.',
  },
  {
    term: 'Trámite / solicitud',
    desc: 'Constancias, carnés y otros pedidos del módulo Solicitudes. Siguen el flujo Pendiente → Aprobada → Entregada.',
  },
  {
    term: 'Escala de notas',
    desc: 'Rango de calificación configurado en Institución (ej. 0 a 20). Los promedios y estados se calculan con ella.',
  },
  {
    term: 'Rol',
    desc: 'Define qué puedes ver y hacer. Si un módulo no aparece en tu menú, es porque tu rol no tiene ese permiso.',
  },
]

/**
 * Centro de ayuda: guías interactivas paso a paso (tour con spotlight).
 * Las guías se filtran según el rol del usuario.
 */
export default function Ayuda() {
  const { user } = useAuth()
  const startTour = useTourRunner()
  const role = getRoleCode(user)
  // El recorrido de bienvenida vive en el héroe; el resto en la grilla.
  const guides = toursForRole(role).filter((t) => t.id !== 'bienvenida')

  return (
    <div className="module-page">
      <PageHeader
        icon="help"
        eyebrow="Acompañamiento"
        title="Centro de ayuda"
        description="Guías interactivas: el sistema se atenúa y solo se ilumina el lugar donde debes actuar, explicándote cada paso."
      />

      <section className="card help-hero">
        <div className="help-hero-copy">
          <span className="help-hero-mark"><Icon name="sparkles" size={22} /></span>
          <div>
            <h2>¿Es tu primera vez aquí?</h2>
            <p>Recorre el sistema en 5 pasos: el menú, tu sesión, los indicadores del Resumen y dónde encontrar estas guías.</p>
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => { void startTour('bienvenida') }}>
          <Icon name="sparkles" size={16} /> Comenzar recorrido
        </button>
      </section>

      <div className="toolbar">
        <h2>Guías para tu rol</h2>
        <span className="muted">{guides.length} disponible{guides.length === 1 ? '' : 's'} · {ROLE_META[role].label}</span>
      </div>

      {guides.length === 0 ? (
        <p className="muted">Tu rol solo tiene el recorrido de bienvenida por ahora.</p>
      ) : (
        <div className="help-grid">
          {guides.map((tour) => (
            <article className="card help-card" key={tour.id}>
              <span className="help-card-icon"><Icon name={tour.icon} size={20} /></span>
              <div className="help-card-copy">
                <h3>{tour.title}</h3>
                <p>{tour.summary}</p>
              </div>
              <footer className="help-card-foot">
                <span>{tour.steps.length} pasos · {tour.module}</span>
                <button className="btn" onClick={() => { void startTour(tour.id) }}>
                  Iniciar <Icon name="arrow" size={14} />
                </button>
              </footer>
            </article>
          ))}
        </div>
      )}

      <div className="toolbar">
        <h2>Glosario rápido</h2>
      </div>

      <div className="card help-glossary">
        <dl>
          {GLOSARIO.map((item) => (
            <div key={item.term}>
              <dt>{item.term}</dt>
              <dd>{item.desc}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
