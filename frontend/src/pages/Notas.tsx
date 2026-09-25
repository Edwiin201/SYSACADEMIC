import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, hasAnyPermission, hasAdminRole } from '../lib/access'
import Icon from '../components/Icon'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'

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

/* ── Página de gestión: filtros + pestañas ───────────────────────── */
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
  const [notice, setNotice] = useState('')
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
    setNotice('')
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
      setNotice(`Notas guardadas para ${items.length} estudiante(s).`)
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
    <div className="module-page">
      <PageHeader
        icon="grades"
        eyebrow="Gestión de evaluaciones"
        title="Notas y calificaciones"
        description="Registra evaluaciones por curso y consulta promedios calculados según su ponderación."
      />

      <div className="tabs">
        <button
          className={tab === 'notas' ? 'active' : ''}
          onClick={() => setTab('notas')}
        >
          Notas
        </button>
        <button
          className={tab === 'evaluaciones' ? 'active' : ''}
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
        <section className="panel">
          <div className="toolbar">
            <h2>Registro de notas</h2>
            {canEdit && rows.length > 0 && (
              <button
                className="btn btn-primary"
                type="submit"
                form="registro-notas"
                disabled={saving}
              >
                <Icon name="check" size={16} /> {saving ? 'Guardando…' : 'Guardar notas'}
              </button>
            )}
          </div>

          {rows.length > 0 ? (
            <form id="registro-notas" onSubmit={handleSave}>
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
                  {notice && <p className="ok">{notice}</p>}
                </>
              )}
            </form>
          ) : (
            <p className="muted">
              No hay estudiantes matriculados en el curso seleccionado, o aún no
              hay materias para el programa.
            </p>
          )}
        </section>
      )}

      {tab === 'evaluaciones' && (
        <EvaluacionesTab
          periodId={filters.period_id}
          subjectId={filters.subject_id}
          isAdmin={isAdmin}
          canEdit={canEdit}
        />
      )}
    </div>
  )
}

/* ── Pestaña: evaluaciones, subperíodos y tipos ───────────────────── */
function EvaluacionesTab({
  periodId,
  subjectId,
  isAdmin,
  canEdit,
}: {
  periodId: string
  subjectId: string
  isAdmin: boolean
  canEdit: boolean
}) {
  const [evalTypes, setEvalTypes] = useState<EvalType[]>([])

  function loadTypes() {
    api.get<EvalType[]>('/grades/evaluation-types').then((res) => setEvalTypes(res.data))
  }

  useEffect(loadTypes, [])

  return (
    <>
      <TiposEvaluacionSection isAdmin={isAdmin} types={evalTypes} onReload={loadTypes} />
      <EvaluacionesCursoSection
        periodId={periodId}
        subjectId={subjectId}
        types={evalTypes}
        canEdit={canEdit}
      />
      <SubperiodosSection periodId={periodId} isAdmin={isAdmin} />
    </>
  )
}

/* ── Sección: tipos de evaluación (CRUD completo) ─────────────────── */
const EMPTY_TYPE_FORM = { code: '', name: '', weight: '25', is_active: true }

function TiposEvaluacionSection({
  isAdmin,
  types,
  onReload,
}: {
  isAdmin: boolean
  types: EvalType[]
  onReload: () => void
}) {
  const [modal, setModal] = useState<{ mode: 'create' } | { mode: 'edit'; row: EvalType } | null>(null)
  const [form, setForm] = useState(EMPTY_TYPE_FORM)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<EvalType | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm(EMPTY_TYPE_FORM)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: EvalType) {
    setForm({
      code: row.code,
      name: row.name,
      weight: String(row.weight),
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!modal) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (modal.mode === 'edit') {
        await api.put(`/grades/evaluation-types/${modal.row.id}`, {
          name: form.name,
          weight: Number(form.weight),
          is_active: form.is_active,
        })
        setNotice(`Tipo de evaluación ${form.name} actualizado.`)
      } else {
        await api.post('/grades/evaluation-types', {
          code: form.code,
          name: form.name,
          weight: Number(form.weight),
        })
        setNotice(`Tipo de evaluación ${form.name} creado.`)
      }
      setModal(null)
      onReload()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al guardar el tipo de evaluación')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/grades/evaluation-types/${pendingDelete.id}`)
      setNotice(`Tipo de evaluación ${pendingDelete.name} eliminado.`)
      setPendingDelete(null)
      onReload()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        e.response?.data?.detail ??
          'No se pudo eliminar. Verifica que no tenga datos relacionados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <section className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Tipos de evaluación (pesos del promedio)</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear tipo
          </button>
        )}
      </div>

      {!isAdmin ? (
        <p className="muted">Solo los administradores pueden gestionar los tipos de evaluación.</p>
      ) : types.length === 0 ? (
        <p className="muted">Aún no hay tipos de evaluación configurados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Código</th>
              <th>Nombre</th>
              <th>Peso %</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {types.map((t) => (
              <tr key={t.id}>
                <td><code>{t.code}</code></td>
                <td><strong>{t.name}</strong></td>
                <td>{t.weight}</td>
                <td>
                  {t.is_active ? <span className="badge">Activo</span> : <span className="badge badge-warn">Inactivo</span>}
                </td>
                <td>
                  <div className="row-actions">
                    <button className="btn-icon" onClick={() => openEdit(t)} title="Editar">
                      <Icon name="edit" size={14} /> Editar
                    </button>
                    <button className="btn-icon danger" onClick={() => setPendingDelete(t)} title="Eliminar">
                      <Icon name="trash" size={14} /> Eliminar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Modal
        open={modal !== null}
        title={modal?.mode === 'edit' ? 'Editar tipo de evaluación' : 'Nuevo tipo de evaluación'}
        description="Define el código, el nombre y el peso porcentual con el que participa en el promedio."
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            Código *
            <input
              placeholder="Ej.: practica1 (solo minúsculas, números y guion bajo)"
              value={form.code}
              onChange={(e) => update('code', e.target.value)}
              disabled={modal?.mode === 'edit'}
              required
            />
          </label>
          <label className="full">
            Nombre *
            <input
              placeholder="Ej.: Práctica 1"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
          <label>
            Peso porcentual *
            <input
              type="number"
              min="0"
              max="100"
              step="5"
              value={form.weight}
              onChange={(e) => update('weight', e.target.value)}
              required
            />
          </label>
          {modal?.mode === 'edit' && (
            <label className="check">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => update('is_active', e.target.checked)}
              />
              Tipo activo
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy
              ? 'Guardando…'
              : modal?.mode === 'edit'
                ? 'Guardar cambios'
                : 'Crear tipo de evaluación'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar tipo de evaluación"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar el tipo <strong>{pendingDelete.name}</strong> ({pendingDelete.code})?{' '}
              No se eliminará si ya tiene evaluaciones o notas registradas.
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
    </section>
  )
}

/* ── Sección: evaluaciones del curso (solo crear) ─────────────────── */
function EvaluacionesCursoSection({
  periodId,
  subjectId,
  types,
  canEdit,
}: {
  periodId: string
  subjectId: string
  types: EvalType[]
  canEdit: boolean
}) {
  const [items, setItems] = useState<EvalRow[]>([])
  const [modal, setModal] = useState(false)
  const [typeId, setTypeId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  function load() {
    if (!periodId) {
      setItems([])
      return
    }
    const params: Record<string, string> = { period_id: periodId }
    if (subjectId) params.subject_id = subjectId
    api.get<EvalRow[]>('/grades/evaluations', { params }).then((res) => setItems(res.data))
  }

  useEffect(load, [periodId, subjectId])

  function openCreate() {
    setTypeId(types[0] ? String(types[0].id) : '')
    setError('')
    setModal(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!subjectId || !typeId) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.post('/grades/evaluations', {
        period_id: Number(periodId),
        subject_id: Number(subjectId),
        evaluation_type_id: Number(typeId),
      })
      setNotice('Evaluación creada para el curso seleccionado.')
      setModal(false)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear la evaluación')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Evaluaciones del curso seleccionado</h2>
        {canEdit && subjectId && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear evaluación
          </button>
        )}
      </div>

      {!subjectId ? (
        <p className="muted">Selecciona una materia en los filtros para ver sus evaluaciones.</p>
      ) : items.length === 0 ? (
        <p className="muted">Aún no hay evaluaciones creadas para este curso.</p>
      ) : (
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
            {items.map((ev) => (
              <tr key={ev.id}>
                <td><strong>{ev.name}</strong></td>
                <td><code>{ev.type_code}</code></td>
                <td>{ev.type_weight}</td>
                <td>
                  {ev.subperiod_name || '—'}
                  {ev.subperiod_closed && <span className="badge badge-danger"> Cerrado</span>}
                </td>
                <td>{ev.notas_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Modal
        open={modal}
        title="Nueva evaluación del curso"
        description={`Se creará en el período ${periodId} para la materia seleccionada.`}
        onClose={() => setModal(false)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            Tipo de evaluación *
            <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required>
              {types.map((t) => (
                <option key={t.id} value={t.id}>{t.name} ({t.code})</option>
              ))}
            </select>
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy || types.length === 0}>
            {busy ? 'Guardando…' : 'Crear evaluación'}
          </button>
        </form>
      </Modal>
    </section>
  )
}

/* ── Sección: subperíodos (solo crear) ────────────────────────────── */
const EMPTY_SUBPERIOD_FORM = { name: '', position: '1' }

function SubperiodosSection({ periodId, isAdmin }: { periodId: string; isAdmin: boolean }) {
  const [items, setItems] = useState<SubperiodRow[]>([])
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState(EMPTY_SUBPERIOD_FORM)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [closing, setClosing] = useState<SubperiodRow | null>(null)
  const [closeBusy, setCloseBusy] = useState(false)
  const [closeError, setCloseError] = useState('')

  function load() {
    if (!periodId) {
      setItems([])
      return
    }
    api
      .get<SubperiodRow[]>('/grades/subperiods', { params: { period_id: periodId } })
      .then((res) => setItems(res.data))
  }

  useEffect(load, [periodId])

  function openCreate() {
    setForm({ name: '', position: String(items.length + 1) })
    setError('')
    setModal(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!periodId) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.post('/grades/subperiods', {
        period_id: Number(periodId),
        name: form.name,
        position: Number(form.position),
      })
      setNotice(`Subperíodo ${form.name} creado.`)
      setModal(false)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear el subperíodo')
    } finally {
      setBusy(false)
    }
  }

  async function confirmClose() {
    if (!closing) return
    setCloseBusy(true)
    setCloseError('')
    try {
      const res = await api.post<{ detail: string }>(`/grades/subperiods/${closing.id}/close`)
      setNotice(res.data.detail)
      setClosing(null)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setCloseError(e.response?.data?.detail ?? 'No se pudo cerrar el subperíodo')
    } finally {
      setCloseBusy(false)
    }
  }

  return (
    <section className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Subperíodos del período</h2>
        {isAdmin && periodId && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear subperíodo
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay subperíodos para el período seleccionado.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Posición</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((sp) => (
              <tr key={sp.id}>
                <td><strong>{sp.name}</strong></td>
                <td>{sp.position}</td>
                <td>
                  {sp.is_closed ? (
                    <span className="badge badge-danger">Cerrado</span>
                  ) : sp.is_active ? (
                    <span className="badge">Activo</span>
                  ) : (
                    <span className="badge">Abierto</span>
                  )}
                </td>
                {isAdmin && (
                  <td>
                    <div className="row-actions">
                      {!sp.is_closed && (
                        <button
                          className="btn-icon"
                          onClick={() => {
                            setCloseError('')
                            setClosing(sp)
                          }}
                          title="Cerrar"
                        >
                          <Icon name="close" size={14} /> Cerrar
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Modal
        open={modal}
        title="Nuevo subperíodo"
        description="Los subperíodos ordenan las evaluaciones dentro de un período académico."
        onClose={() => setModal(false)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            Nombre *
            <input
              placeholder="Ej.: Primer bimestre"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label>
            Posición *
            <input
              type="number"
              min="1"
              step="1"
              value={form.position}
              onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
              required
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : 'Crear subperíodo'}
          </button>
        </form>
      </Modal>

      <Modal
        open={closing !== null}
        title="Cerrar subperíodo"
        description="Al cerrar un subperíodo sus notas quedan congeladas."
        onClose={closeBusy ? () => undefined : () => setClosing(null)}
        size="sm"
        footer={
          <>
            <button className="btn" onClick={() => setClosing(null)} disabled={closeBusy}>
              Cancelar
            </button>
            <button className="btn btn-danger" onClick={confirmClose} disabled={closeBusy}>
              {closeBusy ? 'Cerrando…' : 'Cerrar subperíodo'}
            </button>
          </>
        }
      >
        <div className="modal-message">
          ¿Seguro de cerrar el subperíodo <strong>{closing?.name}</strong>? Las notas ya
          registradas quedarán congeladas y no podrán modificarse.
        </div>
        {closeError && <p className="error">{closeError}</p>}
      </Modal>
    </section>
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
