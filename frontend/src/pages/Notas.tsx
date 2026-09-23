import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface Subject { id: number; name: string; code: string | null }
interface Student { id: number; first_name: string; last_name: string; document_number: string }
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

export default function Notas() {
  const { user } = useAuth()
  const canEdit = user?.role === 'admin' || user?.role === 'docente'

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

  return (
    <div>
      <h1>📝 Notas y Calificaciones</h1>
      <p className="muted">
        Selecciona el curso y materia para registrar las notas de los
        estudiantes. El promedio y estado se calculan según la escala de la
        institución.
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
        <label className="full">
          Materia
          <select value={filters.subject_id} onChange={(e) => setFilter('subject_id', e.target.value)}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.code ? ` (${s.code})` : ''}</option>
            ))}
          </select>
        </label>
      </div>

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
    </div>
  )
}