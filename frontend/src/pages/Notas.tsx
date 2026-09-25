import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, hasAnyPermission, hasAdminRole } from '../lib/access'
import Icon from '../components/Icon'
import PageHeader from '../components/PageHeader'

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface Subject { id: number; name: string; code: string | null }
interface Student { id: number; user_id: number | null; first_name: string; last_name: string; document_number: string }
interface Enrollment {
  id: number
  student_id: number
  period_id: number
  program_id: number
  grade_id: number
  section_id: number | null
  status: string
}
interface GradeRow {
  id: number | null
  enrollment_id: number
  subject_id: number
  partial_one: string
  partial_two: string
  partial_three: string
  final_note: string
  average: number | null
  passed: boolean | null
}
interface EvalType {
  id: number
  code: string
  name: string
  weight: number
  is_active: boolean
}
interface EvalRow {
  id: number
  name: string
  period_id: number | null
  subject_id: number
  subperiod_name: string | null
  subperiod_closed: boolean
  type_code: string | null
  type_name: string | null
  type_weight: number | null
  notas_count: number
}
interface SubperiodRow {
  id: number
  period_id: number
  name: string
  position: number
  is_active: boolean
  is_closed: boolean
}

interface Ward {
  id: number
  first_name: string
  last_name: string
}

type Tab = 'notas' | 'evaluaciones'

export default function Notas() {
  const { user } = useAuth()
  const roleCode = getRoleCode(user)
  if (roleCode === 'ESTUDIANTE' || roleCode === 'APODERADO') {
    return <PersonalGrades isGuardian={roleCode === 'APODERADO'} />
  }
  return <GradeManagement />
}

function GradeManagement() {
  const { user } = useAuth()
  const isAdmin = hasAdminRole(user)
  const canEdit = hasAnyPermission(user, ['notas:registrar'])

  const [tab, setTab] = useState<Tab>('notas')

  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [students, setStudents] = useState<Student[]>([])

  const [filters, setFilters] = useState({
    period_id: '',
    program_id: '',
    grade_id: '',
    section_id: '',
    subject_id: '',
  })
  const [rows, setRows] = useState<GradeRow[]>([])
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  // Estado de la pestaña Evaluaciones
  const [evalTypes, setEvalTypes] = useState<EvalType[]>([])
  const [evalTypesDraft, setEvalTypesDraft] = useState<Record<number, string>>({})
  const [newType, setNewType] = useState({ code: '', name: '', weight: '25' })
  const [newEvalTypeId, setNewEvalTypeId] = useState('')
  const [evaluations, setEvaluations] = useState<EvalRow[]>([])
  const [subperiods, setSubperiods] = useState<SubperiodRow[]>([])
  const [evalMsg, setEvalMsg] = useState('')
  const [evalErr, setEvalErr] = useState('')

  useEffect(() => {
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      setFilters((f) => ({ ...f, period_id: active ? String(active.id) : '' }))
    })
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setFilters((f) => ({ ...f, program_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
  }, [])

  // Cargar grados según programa
  useEffect(() => {
    if (!filters.program_id) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: filters.program_id } }).then((res) => {
      setGrades(res.data)
      setFilters((f) => ({ ...f, grade_id: res.data[0] ? String(res.data[0].id) : '', section_id: '' }))
    })
  }, [filters.program_id])

  // Cargar secciones según grado
  useEffect(() => {
    if (!filters.grade_id) return
    api.get<Section[]>('/academic/sections', { params: { grade_id: filters.grade_id } }).then((res) => {
      setSections(res.data)
      setFilters((f) => ({
        ...f,
        section_id: res.data[0] ? String(res.data[0].id) : '',
      }))
    })
  }, [filters.grade_id])

  // Cargar materias según programa
  useEffect(() => {
    if (!filters.program_id) return
    api.get<Subject[]>('/academic/subjects', { params: { program_id: filters.program_id } }).then((res) => {
      setSubjects(res.data)
      setFilters((f) => ({ ...f, subject_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
  }, [filters.program_id])

  const studentOf = (studentId: number) =>
    students.find((s) => s.id === studentId)

  async function loadGrid() {
    if (!filters.period_id || !filters.program_id || !filters.grade_id) return
    const list = await api.get<Enrollment[]>('/students/enrollments/list', {
      params: {
        period_id: filters.period_id,
        program_id: filters.program_id,
        grade_id: filters.grade_id,
      },
    })

    // Notas existentes para precargar
    let existing: GradeRow[] = []
    if (filters.subject_id && list.data.length > 0) {
      const gradesList = await api.get<GradeRow[]>('/grades', {
        params: {
          period_id: filters.period_id,
          program_id: filters.program_id,
          grade_id: filters.grade_id,
          subject_id: filters.subject_id,
        },
      })
      existing = gradesList.data
    }

    const rowsMap = new Map<number, GradeRow>()
    existing.forEach((g) => rowsMap.set(g.enrollment_id, g))
    setRows(
      list.data
        .filter((e) => e.status === 'activo')
        .map((e) => {
          const prev = rowsMap.get(e.id)
          return {
            id: prev?.id ?? null,
            enrollment_id: e.id,
            subject_id: filters.subject_id ? Number(filters.subject_id) : 0,
            partial_one: prev?.partial_one != null ? String(prev.partial_one) : '',
            partial_two: prev?.partial_two != null ? String(prev.partial_two) : '',
            partial_three: prev?.partial_three != null ? String(prev.partial_three) : '',
            final_note: prev?.final_note != null ? String(prev.final_note) : '',
            average: prev?.average ?? null,
            passed: prev?.passed ?? null,
          }
        }),
    )
  }

  useEffect(() => {
    loadGrid()
  }, [filters.period_id, filters.program_id, filters.grade_id, filters.subject_id])

  function updateCell(index: number, field: keyof GradeRow, value: string) {
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, [field]: value } : r)))
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMessage('')
    setError('')
    const items = rows
      .filter((r) => r.subject_id > 0)
      .map((r) => ({
        enrollment_id: r.enrollment_id,
        subject_id: r.subject_id,
        partial_one: r.partial_one ? Number(r.partial_one) : null,
        partial_two: r.partial_two ? Number(r.partial_two) : null,
        partial_three: r.partial_three ? Number(r.partial_three) : null,
        final_note: r.final_note ? Number(r.final_note) : null,
      }))
    try {
      const res = await api.post<GradeRow[]>('/grades/bulk', { items })
      setRows((rs) =>
        rs.map((r) => {
          const updated = res.data.find((x) => x.enrollment_id === r.enrollment_id)
          return updated
            ? {
                ...r,
                id: updated.id,
                average: updated.average,
                passed: updated.passed,
              }
            : r
        }),
      )
      setMessage(`Notas guardadas para ${items.length} estudiante(s).`)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al guardar las notas')
    } finally {
      setSaving(false)
    }
  }

  const setFilter = (key: keyof typeof filters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }))

  // ------------------------- Vista Evaluaciones ------------------------------

  function loadEvaluaciones() {
    if (!filters.period_id) return
    const params: Record<string, string> = { period_id: filters.period_id }
    if (filters.subject_id) params.subject_id = filters.subject_id
    api
      .get<EvalType[]>('/grades/evaluation-types')
      .then((res) => {
        setEvalTypes(res.data)
        setNewEvalTypeId((cur) => (cur || String(res.data[0]?.id ?? '')))
      })
    api.get<EvalRow[]>('/grades/evaluations', { params }).then((res) => setEvaluations(res.data))
    api.get<SubperiodRow[]>('/grades/subperiods', { params: { period_id: filters.period_id } }).then((res) => setSubperiods(res.data))
  }

  useEffect(() => {
    if (tab === 'evaluaciones') loadEvaluaciones()
  }, [tab, filters.period_id, filters.subject_id])

  async function saveTypeWeight(t: EvalType) {
    const value = Number(evalTypesDraft[t.id])
    if (Number.isNaN(value)) return
    const res = await api.put<EvalType>(`/grades/evaluation-types/${t.id}`, { weight: value })
    setEvalTypes((ts) => ts.map((x) => (x.id === t.id ? res.data : x)))
    setEvalTypesDraft((d) => ({ ...d, [t.id]: '' }))
  }

  async function addType(e: FormEvent) {
    e.preventDefault()
    setEvalErr('')
    setEvalMsg('')
    try {
      await api.post('/grades/evaluation-types', {
        code: newType.code,
        name: newType.name,
        weight: Number(newType.weight),
      })
      setNewType({ code: '', name: '', weight: '25' })
      setEvalMsg('Tipo de evaluación creado.')
      loadEvaluaciones()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setEvalErr(ex.response?.data?.detail ?? 'Error al crear el tipo')
    }
  }

  async function addEvaluation(e: FormEvent) {
    e.preventDefault()
    if (!newEvalTypeId || !filters.subject_id) return
    setEvalErr('')
    setEvalMsg('')
    try {
      await api.post('/grades/evaluations', {
        period_id: Number(filters.period_id),
        subject_id: Number(filters.subject_id),
        evaluation_type_id: Number(newEvalTypeId),
      })
      setEvalMsg('Evaluación creada para el curso.')
      loadEvaluaciones()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setEvalErr(ex.response?.data?.detail ?? 'Error al crear la evaluación')
    }
  }

  async function closeSubperiod(sp: SubperiodRow) {
    if (!confirm(`¿Cerrar el subperíodo "${sp.name}"? Se congelarán sus notas.`)) return
    await api.post(`/grades/subperiods/${sp.id}/close`)
    loadEvaluaciones()
  }

  return (
    <div className="module-page">
      <PageHeader
        icon="grades"
        eyebrow="Gestión de evaluaciones"
        title="Notas y calificaciones"
        description="Registra evaluaciones por curso y consulta promedios calculados según su ponderación."
      />

      <div className="tabs">
        <button
          className={tab === 'notas' ? 'tab tab-active' : 'tab'}
          onClick={() => setTab('notas')}
        >
          Notas
        </button>
        <button
          className={tab === 'evaluaciones' ? 'tab tab-active' : 'tab'}
          onClick={() => setTab('evaluaciones')}
        >
          Evaluaciones y pesos
        </button>
      </div>

      <div className="card form-grid">
        <label>
          Período
          <select value={filters.period_id} onChange={(e) => setFilter('period_id', e.target.value)}>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label>
          Programa
          <select value={filters.program_id} onChange={(e) => setFilter('program_id', e.target.value)}>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label>
          Grado
          <select value={filters.grade_id} onChange={(e) => setFilter('grade_id', e.target.value)}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        <label>
          Sección
          <select value={filters.section_id} onChange={(e) => setFilter('section_id', e.target.value)}>
            <option value="">Todas</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label className="full">
          Materia
          <select value={filters.subject_id} onChange={(e) => setFilter('subject_id', e.target.value)}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.code ? ` (${s.code})` : ''}</option>
            ))}
          </select>
        </label>
      </div>

      {tab === 'notas' && (
        <>
          {rows.length > 0 && (
            <form onSubmit={handleSave}>
              <table>
                <thead>
                  <tr>
                    <th>Estudiante</th>
                    <th>Nota 1</th>
                    <th>Nota 2</th>
                    <th>Nota 3</th>
                    <th>Nota final</th>
                    <th>Promedio</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const st = studentOf(r.enrollment_id)
                    const average =
                      r.average ??
                      (() => {
                        const values = [r.partial_one, r.partial_two, r.partial_three]
                          .map((v) => (v ? Number(v) : null))
                          .filter((v): v is number => v !== null)
                        if (r.final_note) return Number(r.final_note)
                        return values.length > 0
                          ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100
                          : null
                      })()
                    return (
                      <tr key={r.enrollment_id}>
                        <td>
                          <strong>{st ? `${st.last_name}, ${st.first_name}` : `#${r.enrollment_id}`}</strong>
                        </td>
                        {(['partial_one', 'partial_two', 'partial_three', 'final_note'] as const).map((field) => (
                          <td key={field}>
                            <input
                              className="nota-input"
                              type="number"
                              step="0.1"
                              min="0"
                              max="20"
                              value={r[field]}
                              disabled={!canEdit}
                              onChange={(e) => updateCell(i, field, e.target.value)}
                            />
                          </td>
                        ))}
                        <td>{average ?? '—'}</td>
                        <td>
                          {average == null ? (
                            '—'
                          ) : (
                            <span className={average >= 10.5 ? 'badge' : 'badge badge-danger'}>
                              {average >= 10.5 ? 'Aprobado' : 'Reprobado'}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>

              {canEdit && (
                <>
                  {error && <p className="error">{error}</p>}
                  {message && <p className="ok">{message}</p>}
                  <div className="row" style={{ marginTop: 12 }}>
                    <button className="btn btn-primary" disabled={saving}>
                      {saving ? 'Guardando…' : 'Guardar notas'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {rows.length === 0 && (
            <p className="muted">
              No hay estudiantes matriculados en el curso seleccionado, o aún no
              hay materias para el programa.
            </p>
          )}
        </>
      )}

      {tab === 'evaluaciones' && (
        <>
          {evalMsg && <p className="ok">{evalMsg}</p>}
          {evalErr && <p className="error">{evalErr}</p>}

          <div className="card">
            <h2>Tipos de evaluación (pesos del promedio)</h2>
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nombre</th>
                  <th>Peso %</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {evalTypes.map((t) => (
                  <tr key={t.id}>
                    <td><code>{t.code}</code></td>
                    <td>{t.name}</td>
                    <td>
                      <input
                        className="nota-input"
                        type="number"
                        min="0"
                        max="100"
                        step="5"
                        value={evalTypesDraft[t.id] ?? String(t.weight)}
                        disabled={!isAdmin}
                        onChange={(e) =>
                          setEvalTypesDraft((d) => ({ ...d, [t.id]: e.target.value }))
                        }
                      />
                    </td>
                    <td>
                      {isAdmin && (evalTypesDraft[t.id] ?? String(t.weight)) !== String(t.weight) && (
                        <button className="btn btn-ghost small-btn" onClick={() => saveTypeWeight(t)}>
                          💾
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {isAdmin && (
              <form className="row" onSubmit={addType} style={{ gap: 8, marginTop: 8 }}>
                <input
                  className="input"
                  placeholder="codigo (p.ej. practica1)"
                  value={newType.code}
                  onChange={(e) => setNewType({ ...newType, code: e.target.value })}
                  required
                />
                <input
                  className="input"
                  placeholder="Nombre"
                  value={newType.name}
                  onChange={(e) => setNewType({ ...newType, name: e.target.value })}
                  required
                />
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="100"
                  value={newType.weight}
                  onChange={(e) => setNewType({ ...newType, weight: e.target.value })}
                  required
                />
                <button className="btn btn-primary">Crear tipo</button>
              </form>
            )}
          </div>

          {filters.subject_id && (
            <div className="card">
              <h2>Evaluaciones del curso seleccionado</h2>
              <table>
                <thead>
                  <tr>
                    <th>Evaluación</th>
                    <th>Tipo</th>
                    <th>Peso %</th>
                    <th>Subperíodo</th>
                    <th>Notas</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluations.map((ev) => (
                    <tr key={ev.id}>
                      <td>{ev.name}</td>
                      <td><code>{ev.type_code}</code></td>
                      <td>{ev.type_weight}</td>
                      <td>
                        {ev.subperiod_name || '—'}
                        {ev.subperiod_closed && <span className="badge badge-danger">Cerrado</span>}
                      </td>
                      <td>{ev.notas_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {canEdit && (
                <form className="row" onSubmit={addEvaluation} style={{ gap: 8, marginTop: 8 }}>
                  <select
                    className="input"
                    value={newEvalTypeId}
                    onChange={(e) => setNewEvalTypeId(e.target.value)}
                  >
                    {evalTypes.map((t) => (
                      <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
                    ))}
                  </select>
                  <button className="btn btn-primary">Crear evaluación del curso</button>
                </form>
              )}
            </div>
          )}

          <div className="card">
            <h2>Subperíodos</h2>
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Posición</th>
                  <th>Estado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {subperiods.map((sp) => (
                  <tr key={sp.id}>
                    <td>{sp.name}</td>
                    <td>{sp.position}</td>
                    <td>
                      {sp.is_closed
                        ? <span className="badge badge-danger">Cerrado</span>
                        : sp.is_active
                          ? <span className="badge">Activo</span>
                          : <span className="badge">Abierto</span>}
                    </td>
                    <td>
                      {isAdmin && !sp.is_closed && (
                        <button className="btn btn-ghost" onClick={() => closeSubperiod(sp)}>
                          Cerrar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

function PersonalGrades({ isGuardian }: { isGuardian: boolean }) {
  const { user } = useAuth()
  const [wards, setWards] = useState<Ward[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [rows, setRows] = useState<GradeRow[]>([])
  const [selectedStudent, setSelectedStudent] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadWards = isGuardian
      ? api.get<Ward[]>('/people/my-wards').then((res) => res.data)
      : Promise.resolve<Ward[]>([])
    Promise.all([
      loadWards,
      api.get<Student[]>('/students'),
      api.get<Enrollment[]>('/students/enrollments/list'),
      api.get<Subject[]>('/academic/subjects'),
      api.get<Period[]>('/academic-periods'),
    ]).then(([wardList, studentResponse, enrollmentResponse, subjectResponse, periodResponse]) => {
      setWards(wardList)
      setStudents(studentResponse.data)
      setEnrollments(enrollmentResponse.data)
      setSubjects(subjectResponse.data)
      setPeriods(periodResponse.data)
      const candidateIds = isGuardian
        ? wardList.map((w) => w.id)
        : studentResponse.data.filter((s) => s.user_id === user?.id).map((s) => s.id)
      if (candidateIds[0]) setSelectedStudent(String(candidateIds[0]))
    }).finally(() => setLoading(false))
  }, [isGuardian, user?.id])

  // Prefiere la matrícula activa del período vigente; si no existe, cualquiera activa.
  const activePeriod = periods.find((p) => p.is_active)
  const enrollment = enrollments.find((item) => item.student_id === Number(selectedStudent) && item.status === 'activo' && (!activePeriod || item.period_id === activePeriod.id))
    ?? enrollments.find((item) => item.student_id === Number(selectedStudent) && item.status === 'activo')
  useEffect(() => {
    if (!enrollment) { setRows([]); return }
    api.get<GradeRow[]>('/grades', { params: { enrollment_id: enrollment.id } })
      .then((response) => setRows(response.data))
  }, [enrollment?.id])

  const student = students.find((item) => item.id === Number(selectedStudent))
  const averages = rows.map((row) => row.average).filter((value): value is number => value !== null)
  const average = averages.length ? (averages.reduce((sum, value) => sum + value, 0) / averages.length).toFixed(1) : '—'
  const passed = rows.filter((row) => row.passed).length

  if (loading) return <div className="center">Cargando información académica…</div>
  return <div className="personal-page">
    <div className="page-heading"><div><span className="eyebrow">Consulta académica</span><h1>{isGuardian ? 'Notas de mis representados' : 'Mis calificaciones'}</h1><p>Información privada disponible únicamente para esta cuenta.</p></div><span className="privacy-badge"><Icon name="shield" size={17}/> Vista protegida</span></div>
    {isGuardian && wards.length > 1 && <section className="dashboard-filters ward-filter"><div><Icon name="students"/><span><strong>Seleccionar estudiante</strong><small>Solo aparecen tus representados vinculados</small></span></div><label>Estudiante<select value={selectedStudent} onChange={(event) => setSelectedStudent(event.target.value)}>{wards.map((item) => <option key={item.id} value={item.id}>{item.first_name} {item.last_name}</option>)}</select></label></section>}
    {!student || !enrollment ? <section className="access-denied"><span><Icon name="grades" size={30}/></span><h1>Sin matrícula vinculada</h1><p>Solicita al administrador que vincule correctamente la cuenta.</p></section> : <>
      <section className="student-profile-strip"><span className="avatar student-avatar">{student.first_name[0]}{student.last_name[0]}</span><div><small>Expediente personal</small><strong>{student.first_name} {student.last_name}</strong><span>Matrícula #{enrollment.id}</span></div><span className="status-chip"><i/> {enrollment.status}</span></section>
      <section className="stats-grid learner-stats"><article className="stat-card"><span className="stat-icon tone-blue"><Icon name="grades"/></span><div><small>Promedio general</small><strong>{average}</strong><span>Escala institucional</span></div></article><article className="stat-card"><span className="stat-icon tone-green"><Icon name="check"/></span><div><small>Cursos aprobados</small><strong>{passed}</strong><span>De {rows.length} evaluados</span></div></article><article className="stat-card"><span className="stat-icon tone-violet"><Icon name="book"/></span><div><small>Cursos con notas</small><strong>{rows.length}</strong><span>Periodo actual</span></div></article></section>
      <section className="analytics-card schedule-panel"><header className="card-title"><div><h3>Detalle de calificaciones</h3><p>Solo se muestran las notas de {student.first_name}.</p></div></header>{rows.length ? <div className="responsive-table"><table><thead><tr><th>Materia</th><th>Nota 1</th><th>Nota 2</th><th>Nota 3</th><th>Final</th><th>Promedio</th><th>Estado</th></tr></thead><tbody>{rows.map((row) => <tr key={`${row.enrollment_id}-${row.subject_id}`}><td><strong>{subjects.find((item) => item.id === row.subject_id)?.name ?? 'Materia'}</strong></td><td>{row.partial_one ?? '—'}</td><td>{row.partial_two ?? '—'}</td><td>{row.partial_three ?? '—'}</td><td>{row.final_note ?? '—'}</td><td><strong>{row.average ?? '—'}</strong></td><td>{row.passed == null ? 'Pendiente' : <span className={row.passed ? 'badge' : 'badge badge-danger'}>{row.passed ? 'Aprobado' : 'En proceso'}</span>}</td></tr>)}</tbody></table></div> : <div className="empty-inline"><Icon name="grades"/><span>Aún no se han registrado calificaciones.</span></div>}</section>
    </>}
  </div>
}
