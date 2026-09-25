import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, hasAnyPermission } from '../lib/access'
import Icon from '../components/Icon'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface Student { id: number; user_id: number | null; first_name: string; last_name: string }
interface Enrollment {
  id: number
  student_id: number
  period_id: number
  program_id: number
  grade_id: number
  section_id: number | null
  status: string
}
interface AttendanceRow {
  enrollment_id: number
  student_id?: number
  status: string
}
/** Registro tal como lo devuelve GET /attendance (asistencia marcada por estudiante). */
interface AttendanceRecord {
  id: number
  enrollment_id: number
  date: string
  status: string
  created_at?: string
}

interface Ward {
  id: number
  first_name: string
  last_name: string
}

const STATUS_OPTIONS = [
  { value: 'presente', label: 'Presente' },
  { value: 'ausente', label: 'Ausente' },
  { value: 'tardanza', label: 'Tardanza' },
  { value: 'justificado', label: 'Justificado' },
]

/** Tope de filas del listado para no renderizar historiales enormes. */
const MAX_ROWS = 200

interface Filters {
  period_id: string
  program_id: string
  grade_id: string
  section_id: string
  date: string
}

const statusLabel = (value: string) =>
  STATUS_OPTIONS.find((option) => option.value === value)?.label ?? value

function isoDate(value: string) {
  return value.slice(0, 10)
}

function formatDate(value: string) {
  const iso = isoDate(value)
  const parsed = new Date(`${iso}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? iso : new Intl.DateTimeFormat('es-PE').format(parsed)
}

/**
 * Selects de dependencia (período → programa → grado → sección → fecha).
 * Se usan tanto en el filtro del listado como en el formulario del modal,
 * de modo que el contexto del curso es siempre el mismo.
 */
function DependencyFields({
  filters,
  periods,
  programs,
  grades,
  sections,
  dateFull = false,
  onChange,
}: {
  filters: Filters
  periods: Period[]
  programs: Program[]
  grades: Grade[]
  sections: Section[]
  dateFull?: boolean
  onChange: (key: keyof Filters, value: string) => void
}) {
  return (
    <>
      <label>
        Período
        <select value={filters.period_id} onChange={(e) => onChange('period_id', e.target.value)}>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label>
        Programa
        <select value={filters.program_id} onChange={(e) => onChange('program_id', e.target.value)}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label>
        Grado
        <select value={filters.grade_id} onChange={(e) => onChange('grade_id', e.target.value)}>
          {grades.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      </label>
      <label>
        Sección
        <select value={filters.section_id} onChange={(e) => onChange('section_id', e.target.value)}>
          <option value="">Todas</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      <label className={dateFull ? 'full' : undefined}>
        Fecha *
        <input type="date" value={filters.date} onChange={(e) => onChange('date', e.target.value)} />
      </label>
    </>
  )
}

export default function Asistencia() {
  const { user } = useAuth()
  const roleCode = getRoleCode(user)
  if (roleCode === 'ESTUDIANTE' || roleCode === 'APODERADO') {
    return <PersonalAttendance isGuardian={roleCode === 'APODERADO'} />
  }
  return <AttendanceManagement />
}

function AttendanceManagement() {
  const { user } = useAuth()
  const canEdit = hasAnyPermission(user, ['asistencia:registrar'])

  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [attendance, setAttendance] = useState<AttendanceRow[]>([])
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

  const [filters, setFilters] = useState({
    period_id: '',
    program_id: '',
    grade_id: '',
    section_id: '',
    date: today,
  })
  const [modalOpen, setModalOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<AttendanceRecord | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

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

  useEffect(() => {
    if (!filters.program_id) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: filters.program_id } }).then((res) => {
      setGrades(res.data)
      setFilters((f) => ({ ...f, grade_id: res.data[0] ? String(res.data[0].id) : '', section_id: '' }))
    })
  }, [filters.program_id])

  useEffect(() => {
    if (!filters.grade_id) return
    api.get<Section[]>('/academic/sections', { params: { grade_id: filters.grade_id } }).then((res) => {
      setSections(res.data)
      setFilters((f) => ({ ...f, section_id: res.data[0] ? String(res.data[0].id) : '' }))
    })
  }, [filters.grade_id])

  const studentOf = (studentId: number) => students.find((s) => s.id === studentId)

  const studentLabel = (enrollmentId: number) => {
    const enrollment = enrollments.find((e) => e.id === enrollmentId)
    const st = enrollment ? studentOf(enrollment.student_id) : undefined
    return st ? `${st.last_name}, ${st.first_name}` : `matrícula #${enrollmentId}`
  }

  /**
   * Carga el curso seleccionado: matrículas activas (para marcar) y asistencias
   * ya registradas (listado). Los estados de la fecha elegida se toman del
   * propio listado, por lo que un solo request cubre ambos casos.
   */
  async function load() {
    if (!filters.period_id || !filters.program_id || !filters.grade_id) return
    try {
      const list = await api.get<Enrollment[]>('/students/enrollments/list', {
        params: { period_id: filters.period_id, program_id: filters.program_id, grade_id: filters.grade_id },
      })
      const active = list.data.filter((e) => e.status === 'activo' && (!filters.section_id || e.section_id === Number(filters.section_id)))

      const res = await api.get<AttendanceRecord[]>('/attendance', {
        params: { period_id: filters.period_id, program_id: filters.program_id, grade_id: filters.grade_id },
      })
      const scoped = filters.section_id
        ? res.data.filter((r) => active.some((e) => e.id === r.enrollment_id))
        : res.data
      setRecords(scoped)
      setEnrollments(active)

      const recMap = new Map<number, string>()
      scoped.forEach((r) => {
        if (isoDate(r.date) === filters.date) recMap.set(r.enrollment_id, r.status)
      })
      setAttendance(
        active.map((e) => ({
          enrollment_id: e.id,
          student_id: e.student_id,
          status: recMap.get(e.id) ?? 'presente',
        })),
      )
      setListError('')
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setListError(ex.response?.data?.detail ?? 'No se pudo cargar la asistencia del curso.')
    }
  }

  useEffect(() => {
    load()
  }, [filters.period_id, filters.program_id, filters.grade_id, filters.section_id, filters.date])

  function setStatus(enrollmentId: number, status: string) {
    setAttendance((rows) =>
      rows.map((r) => (r.enrollment_id === enrollmentId ? { ...r, status } : r)),
    )
  }

  const setFilter = (key: keyof typeof filters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }))

  function openCreate() {
    setError('')
    setNotice('')
    setModalOpen(true)
  }

  function closeCreate() {
    if (busy) return
    setModalOpen(false)
    setError('')
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (attendance.length === 0) {
      setError('No hay estudiantes matriculados en el curso seleccionado.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const items = attendance.map((r) => ({ enrollment_id: r.enrollment_id, status: r.status }))
      await api.post('/attendance/bulk', { date: filters.date, items })
      setNotice(`Asistencia del ${formatDate(filters.date)} guardada (${items.length} estudiantes).`)
      setModalOpen(false)
      await load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al guardar la asistencia')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/attendance/${pendingDelete.id}`)
      setNotice(`Asistencia de ${studentLabel(pendingDelete.enrollment_id)} eliminada.`)
      setPendingDelete(null)
      await load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        ex.response?.data?.detail ??
          'No se pudo eliminar. Verifica que el registro no tenga datos relacionados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  const countStatus = (value: string) =>
    attendance.filter((r) => r.status === value).length

  const courseLabel = [
    programs.find((p) => String(p.id) === filters.program_id)?.name,
    grades.find((g) => String(g.id) === filters.grade_id)?.name,
    filters.section_id ? sections.find((s) => String(s.id) === filters.section_id)?.name : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const visibleRecords = records.slice(0, MAX_ROWS)

  return (
    <div className="module-page">
      <PageHeader
        icon="attendance"
        eyebrow="Seguimiento académico"
        title="Asistencia"
        description="Registra y consulta la asistencia diaria de los estudiantes por curso."
      />

      {notice && <p className="ok">{notice}</p>}

      <div className="card form-grid">
        <DependencyFields
          filters={filters}
          periods={periods}
          programs={programs}
          grades={grades}
          sections={sections}
          onChange={setFilter}
        />
      </div>

      <div className="toolbar">
        <h2>Asistencias registradas{courseLabel ? ` · ${courseLabel}` : ''}</h2>
        {canEdit && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Registrar asistencia
          </button>
        )}
      </div>

      {listError && <p className="error">{listError}</p>}

      {visibleRecords.length === 0 && !listError && (
        <p className="muted">Aún no hay asistencias registradas en el curso seleccionado.</p>
      )}

      {visibleRecords.length > 0 && (
        <div className="card panel">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Estudiante</th>
                <th>Matrícula</th>
                <th>Estado</th>
                {canEdit && <th></th>}
              </tr>
            </thead>
            <tbody>
              {visibleRecords.map((r) => (
                <tr key={r.id}>
                  <td>{formatDate(r.date)}</td>
                  <td>
                    <strong>{studentLabel(r.enrollment_id)}</strong>
                  </td>
                  <td>#{r.enrollment_id}</td>
                  <td>
                    <span className={`attendance-status status-${r.status}`}>{statusLabel(r.status)}</span>
                  </td>
                  {canEdit && (
                    <td>
                      <div className="row-actions">
                        <button
                          className="btn-icon danger"
                          onClick={() => {
                            setDeleteError('')
                            setPendingDelete(r)
                          }}
                          title="Eliminar"
                        >
                          <Icon name="trash" size={14} /> Eliminar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {records.length > MAX_ROWS && (
            <p className="muted">Mostrando las {MAX_ROWS} asistencias más recientes de {records.length}.</p>
          )}
        </div>
      )}

      {/* Modal de registro: la asistencia se crea (upsert) por sesión de clase */}
      <Modal
        open={modalOpen}
        title="Registrar asistencia"
        description={`Marca el estado de cada estudiante del ${formatDate(filters.date)}${courseLabel ? ` · ${courseLabel}` : ''}.`}
        onClose={closeCreate}
        size="lg"
      >
        <form onSubmit={handleCreate} className="form-grid">
          <DependencyFields
            filters={filters}
            periods={periods}
            programs={programs}
            grades={grades}
            sections={sections}
            dateFull
            onChange={setFilter}
          />

          {attendance.length > 0 ? (
            <div className="full">
              <div className="row" style={{ margin: '0 0 12px' }}>
                <span className="chip">Presentes: <strong>{countStatus('presente')}</strong></span>
                <span className="chip">Ausentes: <strong>{countStatus('ausente')}</strong></span>
                <span className="chip">Tardanzas: <strong>{countStatus('tardanza')}</strong></span>
                <span className="chip">Justificados: <strong>{countStatus('justificado')}</strong></span>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Estudiante</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.map((r) => {
                    const st = r.student_id !== undefined ? studentOf(r.student_id) : undefined
                    return (
                      <tr key={r.enrollment_id}>
                        <td>
                          <strong>{st ? `${st.last_name}, ${st.first_name}` : `#${r.enrollment_id}`}</strong>
                        </td>
                        <td>
                          <select value={r.status} onChange={(e) => setStatus(r.enrollment_id, e.target.value)}>
                            {STATUS_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted full">
              No hay estudiantes matriculados en el curso seleccionado para esta fecha.
            </p>
          )}

          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar asistencia'}
          </button>
        </form>
      </Modal>

      {/* Confirmación de borrado */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar asistencia"
        message={
          pendingDelete ? (
            <>
              ¿Eliminar la asistencia de <strong>{studentLabel(pendingDelete.enrollment_id)}</strong> del{' '}
              <strong>{formatDate(pendingDelete.date)}</strong>? Esta acción no se puede deshacer.{' '}
              No se eliminará si el registro tiene asistencias marcadas en una sesión que no te corresponde.
            </>
          ) : null
        }
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          setPendingDelete(null)
          setDeleteError('')
        }}
        onConfirm={confirmDelete}
      />
    </div>
  )
}

interface PersonalAttendanceRow extends AttendanceRow { date: string }

function PersonalAttendance({ isGuardian }: { isGuardian: boolean }) {
  const { user } = useAuth()
  const [wards, setWards] = useState<Ward[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [records, setRecords] = useState<PersonalAttendanceRow[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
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
      api.get<PersonalAttendanceRow[]>('/attendance'),
      api.get<Period[]>('/academic-periods'),
    ]).then(([wardList, studentResponse, enrollmentResponse, attendanceResponse, periodResponse]) => {
      setWards(wardList)
      setStudents(studentResponse.data)
      setEnrollments(enrollmentResponse.data)
      setRecords(attendanceResponse.data)
      setPeriods(periodResponse.data)
      const candidateIds = isGuardian
        ? wardList.map((w) => w.id)
        : studentResponse.data.filter((s) => s.user_id === user?.id).map((s) => s.id)
      if (candidateIds[0]) setSelectedStudent(String(candidateIds[0]))
    }).finally(() => setLoading(false))
  }, [isGuardian, user?.id])

  // Prefiere la matrícula activa del período vigente; si no existe, cualquiera activa.
  const activePeriod = periods.find((p) => p.is_active)
  const student = students.find((item) => item.id === Number(selectedStudent))
  const enrollment = enrollments.find((item) => item.student_id === student?.id && item.status === 'activo' && (!activePeriod || item.period_id === activePeriod.id))
    ?? enrollments.find((item) => item.student_id === student?.id && item.status === 'activo')
  const attendance = records.filter((item) => item.enrollment_id === enrollment?.id)
  const count = (status: string) => attendance.filter((item) => item.status === status).length
  const rate = attendance.length ? Math.round((count('presente') + count('justificado')) / attendance.length * 100) : 0

  if (loading) return <div className="center">Cargando asistencia…</div>
  return <div className="personal-page">
    <div className="page-heading"><div><span className="eyebrow">Seguimiento personal</span><h1>{isGuardian ? 'Asistencia de mis representados' : 'Mi asistencia'}</h1><p>El historial está limitado a la cuenta autenticada.</p></div><span className="privacy-badge"><Icon name="shield" size={17}/> Vista protegida</span></div>
    {isGuardian && wards.length > 1 && <section className="dashboard-filters ward-filter"><div><Icon name="students"/><span><strong>Seleccionar estudiante</strong><small>Solo aparecen tus representados vinculados</small></span></div><label>Estudiante<select value={selectedStudent} onChange={(event) => setSelectedStudent(event.target.value)}>{wards.map((item) => <option key={item.id} value={item.id}>{item.first_name} {item.last_name}</option>)}</select></label></section>}
    {!student || !enrollment ? <section className="access-denied"><span><Icon name="attendance" size={30}/></span><h1>Sin matrícula vinculada</h1><p>Solicita al administrador que revise la vinculación de esta cuenta.</p></section> : <>
      <section className="student-profile-strip"><span className="avatar student-avatar">{student.first_name[0]}{student.last_name[0]}</span><div><small>Historial de asistencia</small><strong>{student.first_name} {student.last_name}</strong><span>Matrícula #{enrollment.id}</span></div><span className="status-chip"><i/> {rate}% asistencia</span></section>
      <section className="stats-grid learner-stats"><article className="stat-card"><span className="stat-icon tone-green"><Icon name="check"/></span><div><small>Presentes</small><strong>{count('presente')}</strong><span>Registros confirmados</span></div></article><article className="stat-card"><span className="stat-icon tone-amber"><Icon name="calendar"/></span><div><small>Tardanzas</small><strong>{count('tardanza')}</strong><span>Durante el periodo</span></div></article><article className="stat-card"><span className="stat-icon tone-blue"><Icon name="attendance"/></span><div><small>Justificadas</small><strong>{count('justificado')}</strong><span>Ausencias justificadas</span></div></article><article className="stat-card"><span className="stat-icon tone-violet"><Icon name="grades"/></span><div><small>Total de sesiones</small><strong>{attendance.length}</strong><span>Clases registradas</span></div></article></section>
      <section className="analytics-card schedule-panel"><header className="card-title"><div><h3>Historial reciente</h3><p>Solo registros correspondientes a {student.first_name}.</p></div></header>{attendance.length ? <div className="responsive-table"><table><thead><tr><th>Fecha</th><th>Estado</th></tr></thead><tbody>{attendance.map((item, index) => <tr key={`${item.date}-${index}`}><td>{new Intl.DateTimeFormat('es-PE').format(new Date(`${item.date}T12:00:00`))}</td><td><span className={`attendance-status status-${item.status}`}>{STATUS_OPTIONS.find((option) => option.value === item.status)?.label ?? item.status}</span></td></tr>)}</tbody></table></div> : <div className="empty-inline"><Icon name="attendance"/><span>Aún no existen registros de asistencia.</span></div>}</section>
    </>}
  </div>
}
