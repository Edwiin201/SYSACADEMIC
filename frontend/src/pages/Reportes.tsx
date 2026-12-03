import { useEffect, useState } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Icon from '../components/Icon'
import { getRoleCode } from '../lib/access'
import { exportReportCsv, openReportPrint, type ReportColumn } from '../lib/reportExport'

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string }
interface Grade { id: number; name: string }

interface ResumenData {
  periodo: string | null
  matriculas_activas: number
  estudiantes_activos: number
  docentes_activos: number
  saldo_porcobrar: number
  cobrado: number
  pagos_registrados: number
  solicitudes_pendientes: number
  asistencia_30d_pct: number | null
  promedio_general: number | null
}

interface MatRow { programa: string; grado: string; seccion: string; activos: number; retirados: number; egresados: number; suspendidos: number; total: number }
interface NotaRow { estudiante: string; documento: string; grado: string; seccion: string; materia: string; evaluaciones: number; promedio: number | string; estado: string }
interface AsistRow { estudiante: string; documento: string; grado: string; seccion: string; presentes: number; ausentes: number; tardanzas: number; justificados: number; total: number; asistencia_pct: number }
interface CobroRow { concepto: string; cuentas: number; monto: number; cobrado: number; saldo: number }
interface DeudorRow { estudiante: string; documento: string; grado: string; saldo: number }
interface SolRow { tipo: string; pendientes: number; aprobadas: number; rechazadas: number; entregadas: number; canceladas: number; total: number }
interface InstRow { institucion: string; tipo: string; estudiantes: number; docentes: number; matriculas_activas: number; cobrado: number; saldo: number; solicitudes_pendientes: number }

const TAB_META: Record<string, string> = {
  resumen: 'Resumen',
  matriculas: 'Matrículas',
  notas: 'Notas',
  asistencia: 'Asistencia',
  cobros: 'Cobros',
  solicitudes: 'Solicitudes',
  instituciones: 'Instituciones',
}
const ADMIN_TABS = ['resumen', 'matriculas', 'notas', 'asistencia', 'cobros', 'solicitudes']
const SUPER_TABS = [...ADMIN_TABS, 'instituciones']
const DOCENTE_TABS = ['notas', 'asistencia']

const money = (v: number) =>
  `S/ ${v.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function Reportes() {
  const { user, institution } = useAuth()
  const role = getRoleCode(user)
  const tabs = role === 'SUPERADMIN' ? SUPER_TABS : role === 'DOCENTE' ? DOCENTE_TABS : ADMIN_TABS

  const [tab, setTab] = useState(tabs[0])
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [periodo, setPeriodo] = useState<number | ''>('')
  const [programa, setPrograma] = useState<number | ''>('')
  const [grado, setGrado] = useState<number | ''>('')
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [soloRiesgo, setSoloRiesgo] = useState(false)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [resumen, setResumen] = useState<ResumenData | null>(null)
  const [matriculas, setMatriculas] = useState<{ periodo: string | null; rows: MatRow[]; totals: Record<string, number> } | null>(null)
  const [notas, setNotas] = useState<{ periodo: string | null; rows: NotaRow[]; aprobatoria: number | null; summary: Record<string, number | null> } | null>(null)
  const [asistencia, setAsistencia] = useState<{ periodo: string | null; rows: AsistRow[]; summary: Record<string, number | null> } | null>(null)
  const [cobros, setCobros] = useState<{ periodo: string | null; rows: CobroRow[]; totals: Record<string, number>; deudores: DeudorRow[] } | null>(null)
  const [solicitudes, setSolicitudes] = useState<{ rows: SolRow[]; totals: Record<string, number> } | null>(null)
  const [instituciones, setInstituciones] = useState<{ rows: InstRow[] } | null>(null)

  // Catálogos iniciales
  useEffect(() => {
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const activo = res.data.find((p) => p.is_active)
      if (activo) setPeriodo(activo.id)
    })
    api.get<Program[]>('/academic/programs').then((res) => setPrograms(res.data))
  }, [])

  // Grados según programa seleccionado
  useEffect(() => {
    setGrado('')
    if (!programa) { setGrades([]); return }
    api.get<Grade[]>('/academic/grades', { params: { program_id: programa } }).then((res) => setGrades(res.data))
  }, [programa])

  async function loadTab(t: string) {
    setLoading(true)
    setError('')
    try {
      const params: Record<string, unknown> = { periodo_id: periodo || undefined }
      if (t === 'matriculas') params.programa_id = programa || undefined
      if (t === 'notas' || t === 'asistencia') {
        params.programa_id = programa || undefined
        params.grado_id = grado || undefined
      }
      if (t === 'notas' && soloRiesgo) params.solo_riesgo = true
      if (t === 'asistencia') {
        params.desde = desde || undefined
        params.hasta = hasta || undefined
      }
      switch (t) {
        case 'resumen': setResumen((await api.get<ResumenData>('/reports/resumen')).data); break
        case 'matriculas': setMatriculas((await api.get('/reports/matriculas', { params })).data); break
        case 'notas': setNotas((await api.get('/reports/notas', { params })).data); break
        case 'asistencia': setAsistencia((await api.get('/reports/asistencia', { params })).data); break
        case 'cobros': setCobros((await api.get('/reports/cobros', { params })).data); break
        case 'solicitudes': setSolicitudes((await api.get('/reports/solicitudes')).data); break
        case 'instituciones': setInstituciones((await api.get('/reports/instituciones')).data); break
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'No se pudo generar el reporte')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (periodo || tab === 'resumen' || tab === 'solicitudes' || tab === 'instituciones') loadTab(tab)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, periodo, programa, grado, desde, hasta, soloRiesgo])

  const showProgramFilters = ['matriculas', 'notas', 'asistencia'].includes(tab)
  const showGradeFilter = ['notas', 'asistencia'].includes(tab)
  const showDates = tab === 'asistencia'

  // ── Datos del reporte activo (para imprimir / CSV) ──────────────
  function currentReport(): { title: string; subtitle?: string; columns: ReportColumn[]; rows: Record<string, unknown>[] } | null {
    const sub = (p: string | null | undefined) => `${institution?.name ?? ''} · Período ${p ?? '—'}`
    switch (tab) {
      case 'resumen':
        if (!resumen) return null
        return {
          title: 'Resumen institucional',
          subtitle: sub(resumen.periodo),
          columns: [{ label: 'Indicador', key: 'indicador' }, { label: 'Valor', key: 'valor', align: 'right' }],
          rows: [
            { indicador: 'Matrículas activas', valor: resumen.matriculas_activas },
            { indicador: 'Docentes activos', valor: resumen.docentes_activos },
            { indicador: 'Promedio general', valor: resumen.promedio_general ?? '—' },
            { indicador: 'Asistencia 30 días (%)', valor: resumen.asistencia_30d_pct ?? '—' },
            { indicador: 'Cobrado', valor: money(resumen.cobrado) },
            { indicador: 'Saldo por cobrar', valor: money(resumen.saldo_porcobrar) },
            { indicador: 'Solicitudes pendientes', valor: resumen.solicitudes_pendientes },
          ],
        }
      case 'matriculas':
        if (!matriculas?.rows.length) return null
        return {
          title: 'Matrículas por programa y grado',
          subtitle: sub(matriculas.periodo),
          columns: [
            { label: 'Programa', key: 'programa' }, { label: 'Grado', key: 'grado' }, { label: 'Sección', key: 'seccion' },
            { label: 'Activos', key: 'activos', align: 'right' }, { label: 'Retirados', key: 'retirados', align: 'right' },
            { label: 'Egresados', key: 'egresados', align: 'right' }, { label: 'Total', key: 'total', align: 'right' },
          ],
          rows: matriculas.rows as unknown as Record<string, unknown>[],
        }
      case 'notas':
        if (!notas?.rows.length) return null
        return {
          title: 'Promedios por estudiante y curso',
          subtitle: `${sub(notas.periodo)} · Aprobatoria ${notas.aprobatoria ?? '—'}`,
          columns: [
            { label: 'Estudiante', key: 'estudiante' }, { label: 'Grado', key: 'grado' }, { label: 'Sección', key: 'seccion' },
            { label: 'Curso', key: 'materia' }, { label: 'Evals.', key: 'evaluaciones', align: 'right' },
            { label: 'Promedio', key: 'promedio', align: 'right' }, { label: 'Estado', key: 'estado' },
          ],
          rows: notas.rows as unknown as Record<string, unknown>[],
        }
      case 'asistencia':
        if (!asistencia?.rows.length) return null
        return {
          title: 'Asistencia por estudiante',
          subtitle: sub(asistencia.periodo),
          columns: [
            { label: 'Estudiante', key: 'estudiante' }, { label: 'Grado', key: 'grado' }, { label: 'Sección', key: 'seccion' },
            { label: 'P', key: 'presentes', align: 'right' }, { label: 'F', key: 'ausentes', align: 'right' },
            { label: 'T', key: 'tardanzas', align: 'right' }, { label: 'J', key: 'justificados', align: 'right' },
            { label: '% Asistencia', key: 'asistencia_pct', align: 'right' },
          ],
          rows: asistencia.rows as unknown as Record<string, unknown>[],
        }
      case 'cobros':
        if (!cobros?.rows.length) return null
        return {
          title: 'Cartera por cobrar por concepto',
          subtitle: sub(cobros.periodo),
          columns: [
            { label: 'Concepto', key: 'concepto' }, { label: 'Cuentas', key: 'cuentas', align: 'right' },
            { label: 'Monto', key: 'monto', align: 'right' }, { label: 'Cobrado', key: 'cobrado', align: 'right' },
            { label: 'Saldo', key: 'saldo', align: 'right' },
          ],
          rows: cobros.rows as unknown as Record<string, unknown>[],
        }
      case 'solicitudes':
        if (!solicitudes?.rows.length) return null
        return {
          title: 'Solicitudes de trámite por tipo',
          subtitle: institution?.name ?? '',
          columns: [
            { label: 'Trámite', key: 'tipo' }, { label: 'Pend.', key: 'pendientes', align: 'right' },
            { label: 'Aprob.', key: 'aprobadas', align: 'right' }, { label: 'Rechaz.', key: 'rechazadas', align: 'right' },
            { label: 'Entreg.', key: 'entregadas', align: 'right' }, { label: 'Total', key: 'total', align: 'right' },
          ],
          rows: solicitudes.rows as unknown as Record<string, unknown>[],
        }
      case 'instituciones':
        if (!instituciones?.rows.length) return null
        return {
          title: 'Comparativo de instituciones',
          subtitle: 'Vista global del superadministrador',
          columns: [
            { label: 'Institución', key: 'institucion' }, { label: 'Tipo', key: 'tipo' },
            { label: 'Estudiantes', key: 'estudiantes', align: 'right' }, { label: 'Docentes', key: 'docentes', align: 'right' },
            { label: 'Matrículas', key: 'matriculas_activas', align: 'right' }, { label: 'Cobrado', key: 'cobrado', align: 'right' },
            { label: 'Saldo', key: 'saldo', align: 'right' },
          ],
          rows: instituciones.rows as unknown as Record<string, unknown>[],
        }
      default: return null
    }
  }

  const report = currentReport()
  const filename = `reporte-${tab}-${new Date().toISOString().slice(0, 10)}`

  return (
    <div className="module-page">
      <PageHeader
        icon="chart"
        eyebrow="Analítica institucional"
        title="Reportes"
        description={
          role === 'DOCENTE'
            ? 'Consulta los promedios y la asistencia de tus clases asignadas.'
            : 'Indicadores, listados y estadísticas de tu institución, listos para imprimir o exportar.'
        }
      />

      <div className="tabs">
        {tabs.map((t) => (
          <button key={t} className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
            {TAB_META[t]}
          </button>
        ))}
      </div>

      <div className="filter-bar">
        <label>
          Período
          <select value={periodo} onChange={(e) => setPeriodo(Number(e.target.value) || '')}>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}{p.is_active ? ' (activo)' : ''}</option>
            ))}
          </select>
        </label>
        {showProgramFilters && (
          <label>
            Programa
            <select value={programa} onChange={(e) => setPrograma(Number(e.target.value) || '')}>
              <option value="">Todos</option>
              {programs.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
            </select>
          </label>
        )}
        {showGradeFilter && (
          <label>
            Grado
            <select value={grado} onChange={(e) => setGrado(Number(e.target.value) || '')} disabled={!programa}>
              <option value="">Todos</option>
              {grades.map((g) => (<option key={g.id} value={g.id}>{g.name}</option>))}
            </select>
          </label>
        )}
        {showDates && (
          <>
            <label>Desde <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
            <label>Hasta <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
          </>
        )}
        {tab === 'notas' && (
          <label className="check">
            <input type="checkbox" checked={soloRiesgo} onChange={(e) => setSoloRiesgo(e.target.checked)} />
            Solo en riesgo
          </label>
        )}
        <button className="btn-icon" onClick={() => loadTab(tab)} title="Actualizar">
          <Icon name="search" size={14} /> Actualizar
        </button>
      </div>

      <div className="toolbar">
        <h2>{TAB_META[tab]}</h2>
        <div className="row-actions">
          <button className="btn-icon" disabled={!report} onClick={() => report && openReportPrint({ institution: institution?.name ?? 'Institución', title: report.title, subtitle: report.subtitle, columns: report.columns, rows: report.rows })}>
            <Icon name="file" size={14} /> Imprimir
          </button>
          <button className="btn-icon" disabled={!report} onClick={() => report && exportReportCsv(filename, report.columns, report.rows)}>
            <Icon name="chart" size={14} /> Exportar CSV
          </button>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {loading && <p className="muted">Generando reporte…</p>}

      {!loading && tab === 'resumen' && resumen && (
        <>
          <section className="stats-grid">
            <article className="stat-card"><span className="stat-icon tone-violet"><Icon name="students" /></span><div><small>Matrículas activas</small><strong>{resumen.matriculas_activas}</strong><span>Período {resumen.periodo ?? '—'}</span></div></article>
            <article className="stat-card"><span className="stat-icon tone-cyan"><Icon name="teacher" /></span><div><small>Docentes activos</small><strong>{resumen.docentes_activos}</strong><span>Planta institucional</span></div></article>
            <article className="stat-card"><span className="stat-icon tone-amber"><Icon name="grades" /></span><div><small>Promedio general</small><strong>{resumen.promedio_general ?? '—'}</strong><span>Todas las notas del período</span></div></article>
            <article className="stat-card"><span className="stat-icon tone-green"><Icon name="attendance" /></span><div><small>Asistencia (30 días)</small><strong>{resumen.asistencia_30d_pct !== null ? `${resumen.asistencia_30d_pct}%` : '—'}</strong><span>Registros presentes</span></div></article>
            <article className="stat-card"><span className="stat-icon tone-indigo"><Icon name="payments" /></span><div><small>Cobrado</small><strong>{money(resumen.cobrado)}</strong><span>Total abonado</span></div></article>
            <article className="stat-card"><span className="stat-icon tone-rose"><Icon name="payments" /></span><div><small>Saldo por cobrar</small><strong>{money(resumen.saldo_porcobrar)}</strong><span>Cartera abierta</span></div></article>
            <article className="stat-card"><span className="stat-icon tone-blue"><Icon name="file" /></span><div><small>Solicitudes pendientes</small><strong>{resumen.solicitudes_pendientes}</strong><span>Trámites por resolver</span></div></article>
          </section>
        </>
      )}

      {!loading && tab === 'matriculas' && matriculas && (
        <div className="card panel">
          <table>
            <thead><tr><th>Programa</th><th>Grado</th><th>Sección</th><th>Activos</th><th>Retirados</th><th>Egresados</th><th>Suspendidos</th><th>Total</th></tr></thead>
            <tbody>
              {matriculas.rows.map((r, i) => (
                <tr key={i}><td><strong>{r.programa}</strong></td><td>{r.grado}</td><td>{r.seccion}</td><td>{r.activos}</td><td>{r.retirados}</td><td>{r.egresados}</td><td>{r.suspendidos}</td><td><strong>{r.total}</strong></td></tr>
              ))}
              <tr><td colSpan={3}><strong>Totales</strong></td><td><strong>{matriculas.totals.activos}</strong></td><td><strong>{matriculas.totals.retirados}</strong></td><td><strong>{matriculas.totals.egresados}</strong></td><td><strong>{matriculas.totals.suspendidos}</strong></td><td><strong>{matriculas.totals.total}</strong></td></tr>
            </tbody>
          </table>
        </div>
      )}

      {!loading && tab === 'notas' && notas && (
        <>
          <p className="muted">
            {notas.summary.registros ?? 0} registro(s) · Promedio {notas.summary.promedio ?? '—'} · Aprobatoria {notas.aprobatoria ?? '—'} · En riesgo: {notas.summary.en_riesgo ?? 0}
          </p>
          {notas.rows.length === 0 ? (
            <p className="muted">No hay notas registradas con estos filtros.</p>
          ) : (
            <div className="card panel">
              <table>
                <thead><tr><th>Estudiante</th><th>Grado</th><th>Sección</th><th>Curso</th><th>Evals.</th><th>Promedio</th><th>Estado</th></tr></thead>
                <tbody>
                  {notas.rows.map((r, i) => (
                    <tr key={i}>
                      <td><strong>{r.estudiante}</strong><div className="muted small">{r.documento}</div></td>
                      <td>{r.grado}</td><td>{r.seccion}</td><td>{r.materia}</td><td>{r.evaluaciones}</td>
                      <td><strong>{r.promedio}</strong></td>
                      <td><span className={`badge ${r.estado === 'APROBADO' ? 'badge-success' : 'badge-danger'}`}>{r.estado === 'APROBADO' ? 'Aprobado' : 'En riesgo'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!loading && tab === 'asistencia' && asistencia && (
        <>
          <p className="muted">
            {asistencia.summary.estudiantes ?? 0} estudiante(s) · Asistencia promedio {asistencia.summary.promedio_asistencia ?? '—'}%
          </p>
          {asistencia.rows.length === 0 ? (
            <p className="muted">No hay registros de asistencia con estos filtros.</p>
          ) : (
            <div className="card panel">
              <table>
                <thead><tr><th>Estudiante</th><th>Grado</th><th>Sección</th><th>Presentes</th><th>Ausentes</th><th>Tardanzas</th><th>Justificados</th><th>Total</th><th>% Asistencia</th></tr></thead>
                <tbody>
                  {asistencia.rows.map((r, i) => (
                    <tr key={i}>
                      <td><strong>{r.estudiante}</strong><div className="muted small">{r.documento}</div></td>
                      <td>{r.grado}</td><td>{r.seccion}</td><td>{r.presentes}</td><td>{r.ausentes}</td><td>{r.tardanzas}</td><td>{r.justificados}</td><td>{r.total}</td>
                      <td>
                        <span className={`badge ${r.asistencia_pct >= 90 ? 'badge-success' : r.asistencia_pct >= 75 ? 'badge-warn' : 'badge-danger'}`}>
                          {r.asistencia_pct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!loading && tab === 'cobros' && cobros && (
        <>
          <p className="muted">
            Total {money(cobros.totals.monto ?? 0)} · Cobrado {money(cobros.totals.cobrado ?? 0)} · Saldo {money(cobros.totals.saldo ?? 0)}
          </p>
          {cobros.rows.length === 0 ? (
            <p className="muted">No hay cuentas por cobrar con estos filtros.</p>
          ) : (
            <div className="card panel">
              <table>
                <thead><tr><th>Concepto</th><th>Cuentas</th><th>Monto</th><th>Cobrado</th><th>Saldo</th></tr></thead>
                <tbody>
                  {cobros.rows.map((r, i) => (
                    <tr key={i}><td><strong>{r.concepto}</strong></td><td>{r.cuentas}</td><td>{money(r.monto)}</td><td>{money(r.cobrado)}</td><td><strong>{money(r.saldo)}</strong></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {cobros.deudores.length > 0 && (
            <>
              <div className="toolbar"><h2>Mayores deudores</h2></div>
              <div className="card panel">
                <table>
                  <thead><tr><th>Estudiante</th><th>Documento</th><th>Grado</th><th>Saldo</th></tr></thead>
                  <tbody>
                    {cobros.deudores.map((d, i) => (
                      <tr key={i}><td><strong>{d.estudiante}</strong></td><td>{d.documento}</td><td>{d.grado}</td><td><strong>{money(d.saldo)}</strong></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {!loading && tab === 'solicitudes' && solicitudes && (
        <>
          <p className="muted">
            {solicitudes.totals.total ?? 0} solicitud(es) · Pendientes: {solicitudes.totals.pendientes ?? 0} · Entregadas: {solicitudes.totals.entregadas ?? 0}
          </p>
          {solicitudes.rows.length === 0 ? (
            <p className="muted">Aún no hay solicitudes de trámite.</p>
          ) : (
            <div className="card panel">
              <table>
                <thead><tr><th>Trámite</th><th>Pendientes</th><th>Aprobadas</th><th>Rechazadas</th><th>Entregadas</th><th>Canceladas</th><th>Total</th></tr></thead>
                <tbody>
                  {solicitudes.rows.map((r, i) => (
                    <tr key={i}>
                      <td><strong>{r.tipo}</strong></td>
                      <td>{r.pendientes > 0 ? <span className="badge badge-warn">{r.pendientes}</span> : 0}</td>
                      <td>{r.aprobadas}</td><td>{r.rechazadas}</td><td>{r.entregadas}</td><td>{r.canceladas}</td><td><strong>{r.total}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!loading && tab === 'instituciones' && instituciones && (
        <div className="card panel">
          <table>
            <thead><tr><th>Institución</th><th>Tipo</th><th>Estudiantes</th><th>Docentes</th><th>Matrículas activas</th><th>Cobrado</th><th>Saldo</th><th>Solicitudes pend.</th></tr></thead>
            <tbody>
              {instituciones.rows.map((r, i) => (
                <tr key={i}>
                  <td><strong>{r.institucion}</strong></td>
                  <td><span className="badge">{r.tipo}</span></td>
                  <td>{r.estudiantes}</td><td>{r.docentes}</td><td>{r.matriculas_activas}</td>
                  <td>{money(r.cobrado)}</td><td>{money(r.saldo)}</td><td>{r.solicitudes_pendientes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
