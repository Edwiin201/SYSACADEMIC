import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface Student { id: number; first_name: string; last_name: string }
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
  status: string
}

const STATUS_OPTIONS = [
  { value: 'presente', label: 'Presente' },
  { value: 'ausente', label: 'Ausente' },
  { value: 'tardanza', label: 'Tardanza' },
  { value: 'justificado', label: 'Justificado' },
]

export default function Asistencia() {
  const { user } = useAuth()
  const canEdit = user?.role === 'admin' || user?.role === 'docente'

  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [attendance, setAttendance] = useState<AttendanceRow[]>([])
  const today = new Date().toISOString().slice(0, 10)

  const [filters, setFilters] = useState({
    period_id: '',
    program_id: '',
    grade_id: '',
    section_id: '',
    date: today,
  })
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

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

  async function load() {
    if (!filters.period_id || !filters.program_id || !filters.grade_id || !filters.date) return
    const list = await api.get<Enrollment[]>('/students/enrollments/list', {
      params: { period_id: filters.period_id, program_id: filters.program_id, grade_id: filters.grade_id },
    })
    const active = list.data.filter((e) => e.status === 'activo')

    const records = await api.get<AttendanceRow[]>('/attendance', {
      params: { date_filter: filters.date, period_id: filters.period_id, program_id: filters.program_id, grade_id: filters.grade_id },
    })
    const recMap = new Map<number, string>()
    records.data.forEach((r) => recMap.set(r.enrollment_id, r.status))

    setAttendance(
      active.map((e) => ({
        enrollment_id: e.id,
        status: recMap.get(e.id) ?? 'presente',
      })),
    )
  }

  useEffect(() => {
    load()
  }, [filters.period_id, filters.program_id, filters.grade_id, filters.date])

  function setStatus(enrollmentId: number, status: string) {
    setAttendance((rows) =>
      rows.map((r) => (r.enrollment_id === enrollmentId ? { ...r, status } : r)),
    )
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMessage('')
    setError('')
    try {
      const items = attendance.map((r) => ({ enrollment_id: r.enrollment_id, status: r.status }))
      await api.post('/attendance/bulk', { date: filters.date, items })
      setMessage(`Asistencia del ${filters.date} guardada (${items.length} estudiantes).`)
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al guardar la asistencia')
    } finally {
      setSaving(false)
    }
  }

  const setFilter = (key: keyof typeof filters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }))

  const countStatus = (value: string) =>
    attendance.filter((r) => r.status === value).length

  return (
    <div>
      <h1>✅ Asistencia</h1>
      <p className="muted">
        Registra la asistencia diaria de los estudiantes por curso.
      </p>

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
        <label>
          Fecha *
          <input type="date" value={filters.date} onChange={(e) => setFilter('date', e.target.value)} />
        </label>
      </div>

      {attendance.length > 0 && (
        <div className="row" style={{ margin: '12px 0' }}>
          <span className="chip">Presentes: <strong>{countStatus('presente')}</strong></span>
          <span className="chip">Ausentes: <strong>{countStatus('ausente')}</strong></span>
          <span className="chip">Tardanzas: <strong>{countStatus('tardanza')}</strong></span>
          <span className="chip">Justificados: <strong>{countStatus('justificado')}</strong></span>
        </div>
      )}

      {attendance.length > 0 && (
        <form onSubmit={handleSave}>
          <table>
            <thead>
              <tr>
                <th>Estudiante</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {attendance.map((r) => {
                const st = studentOf(r.enrollment_id)
                return (
                  <tr key={r.enrollment_id}>
                    <td>
                      <strong>{st ? `${st.last_name}, ${st.first_name}` : `#${r.enrollment_id}`}</strong>
                    </td>
                    <td>
                      {canEdit ? (
                        <select value={r.status} onChange={(e) => setStatus(r.enrollment_id, e.target.value)}>
                          {STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                      ) : (
                        STATUS_OPTIONS.find((o) => o.value === r.status)?.label ?? r.status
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
                  {saving ? 'Guardando…' : 'Guardar asistencia'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {attendance.length === 0 && (
        <p className="muted">
          No hay estudiantes matriculados en el curso seleccionado para esta fecha.
        </p>
      )}
    </div>
  )
}