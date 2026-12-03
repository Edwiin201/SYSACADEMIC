import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
import { hasAnyPermission } from '../lib/access'

interface Student {
  id: number
  institution_id: number
  user_id: number | null
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  birth_date: string | null
  gender: string | null
  address: string | null
  phone: string | null
  email: string | null
  representative_name: string | null
  representative_phone: string | null
  representative_email: string | null
  is_active: boolean
}

interface Enrollment {
  id: number
  student_id: number
  period_id: number
  program_id: number
  grade_id: number
  section_id: number | null
  salon_id: number | null
  status: string
}

interface Period { id: number; name: string; is_active: boolean }
interface Program { id: number; name: string; kind: string }
interface Grade { id: number; program_id: number; name: string }
interface Section { id: number; grade_id: number; name: string }
interface SalonOpt {
  id: number
  period_id: number
  period_name: string
  program_id: number | null
  program_name: string
  grade_id: number
  grade_name: string
  section_id: number | null
  section_name: string | null
  classroom_name: string | null
  shift: string | null
  capacity: number
  occupancy: number
  is_active: boolean
}
interface EnrollmentCourseView {
  id: number
  subject_id: number
  subject_name: string
  credits: number
  is_required: boolean
}
interface EnrollmentDetail extends Enrollment {
  courses: EnrollmentCourseView[]
}
interface EnrollResponse {
  created: boolean
  message: string
  enrollment: EnrollmentDetail | null
  waitlist: { id: number; salon_id: number; student_id: number; position: number; status: string } | null
}
interface WaitlistEntry {
  id: number
  salon_id: number
  salon_name: string
  student_id: number
  student_name: string
  position: number
  status: string
  requested_at: string
}

type Tab = 'estudiantes' | 'matriculas' | 'apoderados' | 'espera' | 'egresos'

const ESTADOS = ['activo', 'retirado', 'egresado', 'suspendido']
const TIPO_DOC = ['dni', 'carnet', 'pasaporte', 'otros']

const TIPOS_EGRESO = [
  { value: 'EGRESO', label: 'Egreso' },
  { value: 'TRASLADO', label: 'Traslado' },
  { value: 'RETIRO', label: 'Retiro' },
]

interface Graduation {
  id: number
  enrollment_id: number
  estudiante: string | null
  period_id: number | null
  tipo: string
  fecha: string
  promedio_final: number | null
  creditos_aprobados: number
  motivo: string | null
  creado_en?: string
  creditos_totales?: number
  detalle_cursos?: Array<{
    subject_id: number
    subject_name?: string
    promedio: number | null
    creditos: number
    aprobado: boolean
  }>
  matricula_marcada_egresada?: boolean
}

/** Extrae el `detail` del backend (string o lista 422 de FastAPI). */
function detailOf(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { detail?: unknown } } })?.response?.data
  const detail = data?.detail
  if (typeof detail === 'string' && detail) return detail
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        const entry = item as { loc?: unknown[]; msg?: string }
        const field = Array.isArray(entry.loc)
          ? entry.loc.filter((x) => x !== 'body').join('.')
          : ''
        const msg = entry.msg ?? ''
        return field ? `${field}: ${msg}` : msg
      })
      .filter(Boolean)
    if (parts.length) return parts.join(' · ')
  }
  return fallback
}

function salonParams(periodId: string, gradeId: string, sectionId: string) {
  const params: Record<string, string> = { period_id: periodId, grade_id: gradeId }
  if (sectionId) params.section_id = sectionId
  return params
}

/** Consulta los salones de un período/grado/sección sin tocar el estado. */
async function fetchSalons(periodId: string, gradeId: string, sectionId: string): Promise<SalonOpt[]> {
  if (!periodId || !gradeId) return []
  const res = await api.get<SalonOpt[]>('/academic/salons', {
    params: salonParams(periodId, gradeId, sectionId),
  })
  return res.data
}

/** Conserva el salón seleccionado solo si sigue disponible en la lista cargada. */
function keepSalon(current: string, list: SalonOpt[]) {
  return current && list.some((s) => s.id === Number(current)) ? current : ''
}

export default function Estudiantes() {
  const { user } = useAuth()
  const isAdmin = hasAnyPermission(user, ['estudiantes:gestionar', 'matriculas:gestionar', 'apoderados:gestionar'])
  const ownOnly = user?.role_code === 'ESTUDIANTE' || user?.role === 'estudiante'
  const [tab, setTab] = useState<Tab>('estudiantes')
  // Estudiante preseleccionado al llegar desde la fila "Matricular" de la pestaña.
  const [enrollPrefill, setEnrollPrefill] = useState<string | null>(null)

  function selectTab(next: Tab) {
    setTab(next)
    if (next !== 'matriculas') setEnrollPrefill(null)
  }

  function enrollStudent(studentId: number) {
    setEnrollPrefill(String(studentId))
    setTab('matriculas')
  }

  return (
    <div className="module-page">
      <PageHeader
        icon="students"
        eyebrow="Comunidad educativa"
        title="Estudiantes y matrícula"
        description="Gestiona expedientes, matrículas, apoderados y el seguimiento de egresos."
      />

      <div className="tabs">
        <button className={tab === 'estudiantes' ? 'active' : ''} onClick={() => selectTab('estudiantes')}>
          Estudiantes
        </button>
        <button className={tab === 'matriculas' ? 'active' : ''} onClick={() => selectTab('matriculas')}>
          Matrículas
        </button>
        <button className={tab === 'apoderados' ? 'active' : ''} onClick={() => selectTab('apoderados')}>
          Apoderados
        </button>
        <button className={tab === 'espera' ? 'active' : ''} onClick={() => selectTab('espera')}>
          Lista de espera
        </button>
        <button className={tab === 'egresos' ? 'active' : ''} onClick={() => selectTab('egresos')}>
          Expedientes de egreso
        </button>
      </div>

      {tab === 'estudiantes' && (
        <EstudiantesTab isAdmin={isAdmin} ownOnly={ownOnly} userId={user?.id ?? null} onEnroll={enrollStudent} />
      )}
      {tab === 'matriculas' && (
        <MatriculasTab
          isAdmin={isAdmin}
          prefillStudentId={enrollPrefill}
          onPrefillConsumed={() => setEnrollPrefill(null)}
        />
      )}
      {tab === 'apoderados' && <ApoderadosTab isAdmin={isAdmin} />}
      {tab === 'espera' && <WaitlistTab isAdmin={isAdmin} />}
      {tab === 'egresos' && <EgresoTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Estudiantes ──────────────────────────────────────────────────── */
interface StudentFormState {
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  birth_date: string
  gender: string
  address: string
  phone: string
  email: string
  representative_name: string
  representative_phone: string
  representative_email: string
  create_account: boolean
}

const EMPTY_STUDENT: StudentFormState = {
  first_name: '',
  last_name: '',
  document_type: 'dni',
  document_number: '',
  birth_date: '',
  gender: 'masculino',
  address: '',
  phone: '',
  email: '',
  representative_name: '',
  representative_phone: '',
  representative_email: '',
  create_account: true,
}

type StudentModalState = { mode: 'create' } | { mode: 'edit'; row: Student } | null

interface EstudiantesTabProps {
  isAdmin: boolean
  ownOnly: boolean
  userId: number | null
  onEnroll: (studentId: number) => void
}

function EstudiantesTab({ isAdmin, ownOnly, userId, onEnroll }: EstudiantesTabProps) {
  const [items, setItems] = useState<Student[]>([])
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<StudentFormState>(EMPTY_STUDENT)
  const [modal, setModal] = useState<StudentModalState>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Student | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load(searchTerm = search) {
    api
      .get<Student[]>('/students', { params: searchTerm ? { search: searchTerm } : {} })
      .then((res) => setItems(res.data))
  }

  useEffect(() => {
    load('')
  }, [])

  function update(field: keyof StudentFormState, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm(EMPTY_STUDENT)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Student) {
    setForm({
      first_name: row.first_name,
      last_name: row.last_name,
      document_type: row.document_type,
      document_number: row.document_number,
      birth_date: row.birth_date ?? '',
      gender: row.gender ?? 'masculino',
      address: row.address ?? '',
      phone: row.phone ?? '',
      email: row.email ?? '',
      representative_name: row.representative_name ?? '',
      representative_phone: row.representative_phone ?? '',
      representative_email: row.representative_email ?? '',
      create_account: false,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const editingRow = modal?.mode === 'edit' ? modal.row : null
    setBusy(true)
    setError('')
    const payload = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      document_type: form.document_type,
      document_number: form.document_number.trim(),
      birth_date: form.birth_date || null,
      gender: form.gender || null,
      address: form.address || null,
      phone: form.phone || null,
      email: form.email || null,
      representative_name: form.representative_name || null,
      representative_phone: form.representative_phone || null,
      representative_email: form.representative_email || null,
    }
    try {
      if (editingRow) {
        await api.put(`/students/${editingRow.id}`, payload)
        setNotice(`Estudiante ${form.first_name} ${form.last_name} actualizado correctamente.`)
      } else {
        await api.post('/students', { ...payload, create_account: form.create_account })
        setNotice(`Estudiante ${form.first_name} ${form.last_name} registrado correctamente.`)
      }
      setForm(EMPTY_STUDENT)
      setModal(null)
      load('')
    } catch (err: unknown) {
      setError(
        detailOf(
          err,
          editingRow ? 'Error al actualizar el estudiante' : 'Error al registrar el estudiante',
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/students/${pendingDelete.id}`)
      setNotice(`Estudiante ${pendingDelete.last_name}, ${pendingDelete.first_name} eliminado.`)
      setPendingDelete(null)
      load('')
    } catch (err: unknown) {
      setDeleteError(
        detailOf(
          err,
          'No se pudo eliminar. Verifica que el estudiante no tenga matrículas ni pagos asociados.',
        ),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  // El rol estudiante solo ve su propio expediente.
  const visible = ownOnly && userId !== null ? items.filter((s) => s.user_id === userId) : items
  const editing = modal?.mode === 'edit' ? modal.row : null

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Estudiantes registrados</h2>
        <div className="row">
          <input
            className="search-input"
            placeholder="Buscar por nombre o documento…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              load(e.target.value)
            }}
          />
          {isAdmin && (
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={16} /> Crear estudiante
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="muted">Aún no hay estudiantes registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Documento</th>
              <th>Teléfono</th>
              <th>Correo</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.last_name}, {s.first_name}</strong>
                  {s.is_active ? null : <span className="badge badge-warn"> Inactivo</span>}
                </td>
                <td>{s.document_type.toUpperCase()}: {s.document_number}</td>
                <td>{s.phone ?? '—'}</td>
                <td>{s.email ?? '—'}</td>
                {isAdmin && (
                  <td>
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => openEdit(s)} title="Editar">
                        <Icon name="edit" size={14} /> Editar
                      </button>
                      <button
                        className="btn-icon"
                        onClick={() => onEnroll(s.id)}
                        title="Registrar matrícula"
                      >
                        <Icon name="check" size={14} /> Matricular
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => setPendingDelete(s)}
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
      )}

      {/* Modal crear / editar estudiante */}
      <Modal
        open={modal !== null}
        title={editing ? 'Editar estudiante' : 'Nuevo estudiante'}
        description={
          editing
            ? `${editing.last_name}, ${editing.first_name}`
            : 'Completa los datos del expediente y del representante.'
        }
        onClose={() => setModal(null)}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Nombres *
            <input value={form.first_name} onChange={(e) => update('first_name', e.target.value)} required />
          </label>
          <label>
            Apellidos *
            <input value={form.last_name} onChange={(e) => update('last_name', e.target.value)} required />
          </label>
          <label>
            Tipo de documento
            <select value={form.document_type} onChange={(e) => update('document_type', e.target.value)}>
              {TIPO_DOC.map((d) => (
                <option key={d} value={d}>{d.toUpperCase()}</option>
              ))}
            </select>
          </label>
          <label>
            N° de documento *
            <input value={form.document_number} onChange={(e) => update('document_number', e.target.value)} required />
          </label>
          <label>
            Fecha de nacimiento
            <input type="date" value={form.birth_date} onChange={(e) => update('birth_date', e.target.value)} />
          </label>
          <label>
            Género
            <select value={form.gender} onChange={(e) => update('gender', e.target.value)}>
              <option value="masculino">Masculino</option>
              <option value="femenino">Femenino</option>
              <option value="otros">Otro</option>
            </select>
          </label>
          <label>
            Teléfono
            <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
          </label>
          <label>
            Correo
            <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
          </label>
          <label className="full">
            Dirección
            <input value={form.address} onChange={(e) => update('address', e.target.value)} />
          </label>

          <h3 className="full">Representante (colegio)</h3>
          <label className="full">
            Nombre del representante
            <input value={form.representative_name} onChange={(e) => update('representative_name', e.target.value)} />
          </label>
          <label>
            Teléfono del representante
            <input value={form.representative_phone} onChange={(e) => update('representative_phone', e.target.value)} />
          </label>
          <label>
            Correo del representante
            <input type="email" value={form.representative_email} onChange={(e) => update('representative_email', e.target.value)} />
          </label>

          {!editing && (
            <label className="check full">
              <input
                type="checkbox"
                checked={form.create_account}
                onChange={(e) => update('create_account', e.target.checked)}
              />
              Crear cuenta de usuario automáticamente (usuario: documento, clave: 123456)
            </label>
          )}

          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Registrar estudiante'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar estudiante"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar a <strong>{pendingDelete.last_name}, {pendingDelete.first_name}</strong>?{' '}
              No se eliminará si tiene matrículas, notas o pagos registrados.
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

/* ── Matrículas ───────────────────────────────────────────────────── */
interface EnrollmentFormState {
  student_id: string
  period_id: string
  program_id: string
  grade_id: string
  section_id: string
  salon_id: string
  status: string
}

const EMPTY_ENROLLMENT: EnrollmentFormState = {
  student_id: '',
  period_id: '',
  program_id: '',
  grade_id: '',
  section_id: '',
  salon_id: '',
  status: 'activo',
}

type EnrollmentModalState = { mode: 'create' } | { mode: 'edit'; row: Enrollment } | null

interface MatriculasTabProps {
  isAdmin: boolean
  prefillStudentId: string | null
  onPrefillConsumed: () => void
}

function MatriculasTab({ isAdmin, prefillStudentId, onPrefillConsumed }: MatriculasTabProps) {
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [salons, setSalons] = useState<SalonOpt[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])

  const [form, setForm] = useState<EnrollmentFormState>(EMPTY_ENROLLMENT)
  const [modal, setModal] = useState<EnrollmentModalState>(null)
  const [lastEnrollment, setLastEnrollment] = useState<EnrollmentDetail | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [warn, setWarn] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Enrollment | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    async function init() {
      // Estudiante preseleccionado desde la fila "Matricular" de la pestaña Estudiantes.
      const prefill = prefillStudentId
      if (prefill) onPrefillConsumed()

      const [periodRes, programRes, studentRes] = await Promise.all([
        api.get<Period[]>('/academic-periods'),
        api.get<Program[]>('/academic/programs'),
        api.get<Student[]>('/students'),
      ])
      setPeriods(periodRes.data)
      setPrograms(programRes.data)
      setStudents(studentRes.data)

      const active = periodRes.data.find((p) => p.is_active) ?? periodRes.data[0]
      const program = programRes.data[0]
      const next: EnrollmentFormState = {
        ...EMPTY_ENROLLMENT,
        student_id: prefill ?? '',
        period_id: active ? String(active.id) : '',
        program_id: program ? String(program.id) : '',
      }
      if (program) {
        const gradeRes = await api.get<Grade[]>('/academic/grades', { params: { program_id: program.id } })
        setGrades(gradeRes.data)
        const grade = gradeRes.data[0]
        if (grade) {
          next.grade_id = String(grade.id)
          const sectionRes = await api.get<Section[]>('/academic/sections', { params: { grade_id: grade.id } })
          setSections(sectionRes.data)
          if (sectionRes.data[0]) next.section_id = String(sectionRes.data[0].id)
        }
      }
      if (next.grade_id) {
        setSalons(await fetchSalons(next.period_id, next.grade_id, next.section_id))
      }
      setForm(next)
      if (prefill) setModal({ mode: 'create' })
    }
    init()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function loadEnrollments() {
    api.get<Enrollment[]>('/students/enrollments/list').then((res) => setEnrollments(res.data))
  }
  useEffect(loadEnrollments, [])

  const studentName = (id: number) => {
    const s = students.find((x) => x.id === id)
    return s ? `${s.last_name}, ${s.first_name}` : `#${id}`
  }
  const resourceName = (list: { id: number; name: string }[], id: number | null) =>
    list.find((x) => x.id === id)?.name ?? '—'

  function openCreate() {
    setForm((f) => ({ ...f, student_id: '' }))
    setLastEnrollment(null)
    setError('')
    setWarn('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Enrollment) {
    setForm({
      student_id: String(row.student_id),
      period_id: String(row.period_id),
      program_id: String(row.program_id),
      grade_id: String(row.grade_id),
      section_id: row.section_id ? String(row.section_id) : '',
      salon_id: row.salon_id ? String(row.salon_id) : '',
      status: row.status,
    })
    setLastEnrollment(null)
    setError('')
    setWarn('')
    setModal({ mode: 'edit', row })
    hydrateCatalogs(row)
  }

  /** Carga grados, secciones y salones del registro editado sin alterarlo. */
  async function hydrateCatalogs(row: Enrollment) {
    const gradeRes = await api.get<Grade[]>('/academic/grades', { params: { program_id: row.program_id } })
    setGrades(gradeRes.data)
    const sectionRes = await api.get<Section[]>('/academic/sections', { params: { grade_id: row.grade_id } })
    setSections(sectionRes.data)
    setSalons(
      await fetchSalons(
        String(row.period_id),
        String(row.grade_id),
        row.section_id ? String(row.section_id) : '',
      ),
    )
  }

  function onProgramChange(value: string) {
    const periodId = form.period_id
    setSections([])
    setSalons([])
    setForm((f) => ({ ...f, program_id: value, grade_id: '', section_id: '', salon_id: '' }))
    if (!value) {
      setGrades([])
      return
    }
    api.get<Grade[]>('/academic/grades', { params: { program_id: value } }).then(async (res) => {
      setGrades(res.data)
      const grade = res.data[0]
      if (!grade) return
      const sectionRes = await api.get<Section[]>('/academic/sections', { params: { grade_id: grade.id } })
      setSections(sectionRes.data)
      const sectionId = sectionRes.data[0] ? String(sectionRes.data[0].id) : ''
      const salonRes = await fetchSalons(periodId, String(grade.id), sectionId)
      setSalons(salonRes)
      setForm((f) => ({
        ...f,
        grade_id: String(grade.id),
        section_id: sectionId,
        salon_id: keepSalon(f.salon_id, salonRes),
      }))
    })
  }

  function onGradeChange(value: string) {
    const periodId = form.period_id
    setSalons([])
    setForm((f) => ({ ...f, grade_id: value, section_id: '', salon_id: '' }))
    if (!value) {
      setSections([])
      return
    }
    api.get<Section[]>('/academic/sections', { params: { grade_id: value } }).then(async (res) => {
      setSections(res.data)
      const sectionId = res.data[0] ? String(res.data[0].id) : ''
      const salonRes = await fetchSalons(periodId, value, sectionId)
      setSalons(salonRes)
      setForm((f) => ({ ...f, section_id: sectionId, salon_id: keepSalon(f.salon_id, salonRes) }))
    })
  }

  function onSectionChange(value: string) {
    const { period_id: periodId, grade_id: gradeId } = form
    setSalons([])
    setForm((f) => ({ ...f, section_id: value, salon_id: '' }))
    if (!value) return
    fetchSalons(periodId, gradeId, value).then((salonRes) => {
      setSalons(salonRes)
      setForm((f) => ({ ...f, salon_id: keepSalon(f.salon_id, salonRes) }))
    })
  }

  function onPeriodChange(value: string) {
    const { grade_id: gradeId, section_id: sectionId } = form
    setSalons([])
    setForm((f) => ({ ...f, period_id: value, salon_id: '' }))
    fetchSalons(value, gradeId, sectionId).then((salonRes) => {
      setSalons(salonRes)
      setForm((f) => ({ ...f, salon_id: keepSalon(f.salon_id, salonRes) }))
    })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const editingRow = modal?.mode === 'edit' ? modal.row : null
    setBusy(true)
    setError('')
    setWarn('')
    const payload = {
      student_id: Number(form.student_id),
      period_id: Number(form.period_id),
      program_id: Number(form.program_id),
      grade_id: Number(form.grade_id),
      section_id: form.section_id ? Number(form.section_id) : null,
      salon_id: form.salon_id ? Number(form.salon_id) : null,
      status: form.status,
    }
    try {
      if (editingRow) {
        await api.put(`/students/enrollments/${editingRow.id}`, payload)
        setLastEnrollment(null)
        setNotice(`Matrícula de ${studentName(editingRow.student_id)} actualizada correctamente.`)
      } else {
        const res = await api.post<EnrollResponse>('/students/enrollments', payload)
        if (res.data.created && res.data.enrollment) {
          setLastEnrollment(res.data.enrollment)
          const n = res.data.enrollment.courses?.length ?? 0
          setNotice(
            n > 0
              ? `Matrícula creada con ${n} curso${n === 1 ? '' : 's'} del plan de estudios.`
              : 'Matrícula creada correctamente.',
          )
        } else if (res.data.created) {
          setLastEnrollment(null)
          setNotice('Matrícula creada correctamente.')
        } else {
          setLastEnrollment(null)
          setWarn(res.data.message)
        }
      }
      setModal(null)
      loadEnrollments()
    } catch (err: unknown) {
      setError(detailOf(err, editingRow ? 'Error al actualizar la matrícula' : 'Error al crear la matrícula'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/students/enrollments/${pendingDelete.id}`)
      setNotice(`Matrícula de ${studentName(pendingDelete.student_id)} eliminada.`)
      setPendingDelete(null)
      loadEnrollments()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(
          err,
          'No se pudo eliminar. Verifica que la matrícula no tenga pagos ni asistencia registradas.',
        ),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  async function changeStatus(id: number, status: string) {
    const row = enrollments.find((x) => x.id === id)
    if (!row) return
    setActionError('')
    try {
      await api.put(`/students/enrollments/${id}`, {
        student_id: row.student_id,
        period_id: row.period_id,
        program_id: row.program_id,
        grade_id: row.grade_id,
        section_id: row.section_id,
        salon_id: row.salon_id,
        status,
      })
      setNotice('Estado de la matrícula actualizado.')
      loadEnrollments()
    } catch (err: unknown) {
      setActionError(detailOf(err, 'No se pudo actualizar el estado de la matrícula'))
      loadEnrollments()
    }
  }

  const editing = modal?.mode === 'edit' ? modal.row : null

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}
      {warn && <p className="warn">{warn}</p>}
      {actionError && <p className="error">{actionError}</p>}

      <div className="toolbar">
        <h2>Matrículas registradas</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Nueva matrícula
          </button>
        )}
      </div>

      {lastEnrollment && lastEnrollment.courses.length > 0 && (
        <div className="card">
          <h4>Cursos inscritos ({lastEnrollment.courses.length})</h4>
          <table>
            <thead>
              <tr>
                <th>Curso</th>
                <th>Créditos</th>
                <th>Tipo</th>
              </tr>
            </thead>
            <tbody>
              {lastEnrollment.courses.map((c) => (
                <tr key={c.id}>
                  <td>{c.subject_name}</td>
                  <td>{c.credits}</td>
                  <td>{c.is_required ? 'Obligatorio' : 'Electivo'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {enrollments.length === 0 ? (
        <p className="muted">Aún no hay matrículas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Período</th>
              <th>Programa</th>
              <th>Grado</th>
              <th>Sección</th>
              <th>Salón</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {enrollments.map((e) => (
              <tr key={e.id}>
                <td>{studentName(e.student_id)}</td>
                <td>{resourceName(periods, e.period_id)}</td>
                <td>{resourceName(programs, e.program_id)}</td>
                <td>{resourceName(grades, e.grade_id)}</td>
                <td>{resourceName(sections, e.section_id)}</td>
                <td>
                  {(() => {
                    const s = salons.find((x) => x.id === e.salon_id)
                    return s
                      ? `${s.grade_name}${s.section_name ? ` · ${s.section_name}` : ''}`
                      : e.salon_id
                        ? `#${e.salon_id}`
                        : '—'
                  })()}
                </td>
                <td>
                  {isAdmin ? (
                    <select value={e.status} onChange={(ev) => changeStatus(e.id, ev.target.value)}>
                      {ESTADOS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    e.status
                  )}
                </td>
                {isAdmin && (
                  <td>
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => openEdit(e)} title="Editar">
                        <Icon name="edit" size={14} /> Editar
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => setPendingDelete(e)}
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
      )}

      {/* Modal crear / editar matrícula */}
      <Modal
        open={modal !== null}
        title={editing ? 'Editar matrícula' : 'Nueva matrícula'}
        description={
          editing
            ? `${studentName(editing.student_id)} · ${resourceName(periods, editing.period_id)}`
            : 'Elige el estudiante, el período y el salón (opcional, pero control de cupos).'
        }
        onClose={() => setModal(null)}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Estudiante *
            <select value={form.student_id} onChange={(e) => setForm({ ...form, student_id: e.target.value })} required>
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.last_name}, {s.first_name} — {s.document_number}
                </option>
              ))}
            </select>
          </label>
          <label>
            Período *
            <select value={form.period_id} onChange={(e) => onPeriodChange(e.target.value)} required>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.is_active ? ' (activo)' : ''}</option>
              ))}
            </select>
          </label>
          <label>
            Programa *
            <select value={form.program_id} onChange={(e) => onProgramChange(e.target.value)} required>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Grado *
            <select value={form.grade_id} onChange={(e) => onGradeChange(e.target.value)} required>
              {grades.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          <label>
            Sección
            <select value={form.section_id} onChange={(e) => onSectionChange(e.target.value)}>
              <option value="">— Sin sección —</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label>
            Salón (opcional)
            <select value={form.salon_id} onChange={(e) => setForm({ ...form, salon_id: e.target.value })}>
              <option value="">— Sin salón —</option>
              {salons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.period_name} · {s.grade_name}
                  {s.section_name ? ` · ${s.section_name}` : ''} ({s.occupancy}/{s.capacity} cupos)
                </option>
              ))}
            </select>
          </label>
          <label>
            Estado
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {ESTADOS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Registrar matrícula'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar matrícula"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar la matrícula de <strong>{studentName(pendingDelete.student_id)}</strong> en{' '}
              {resourceName(periods, pendingDelete.period_id)}? No se eliminará si tiene pagos o asistencia
              registradas.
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

/* ── Apoderados ───────────────────────────────────────────────────── */
interface Apoderado {
  id: number
  occupation: string | null
  is_active: boolean
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  phone: string | null
  email: string | null
  username: string | null
}

interface Vinculo {
  id: number
  relationship: string
  is_primary_contact: boolean
  authorized_pickup: boolean
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  phone: string | null
  email: string | null
  username: string | null
}

interface GuardianFormState {
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  phone: string
  email: string
  occupation: string
  address: string
  is_active: boolean
  create_account: boolean
  link_to_student: boolean
}

const EMPTY_GUARDIAN: GuardianFormState = {
  first_name: '',
  last_name: '',
  document_type: 'dni',
  document_number: '',
  phone: '',
  email: '',
  occupation: '',
  address: '',
  is_active: true,
  create_account: true,
  link_to_student: true,
}

const EMPTY_LINK = {
  guardian_id: '',
  relationship: 'representante',
  is_primary_contact: true,
  authorized_pickup: false,
}

type GuardianModalState = { mode: 'create' } | { mode: 'edit'; row: Apoderado } | null

function ApoderadosTab({ isAdmin }: { isAdmin: boolean }) {
  const [students, setStudents] = useState<Student[]>([])
  const [guardians, setGuardians] = useState<Apoderado[]>([])
  const [links, setLinks] = useState<Vinculo[]>([])
  const [studentId, setStudentId] = useState('')

  const [form, setForm] = useState<GuardianFormState>(EMPTY_GUARDIAN)
  const [modal, setModal] = useState<GuardianModalState>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkForm, setLinkForm] = useState(EMPTY_LINK)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingUnlink, setPendingUnlink] = useState<Vinculo | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Apoderado | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function loadGuardians() {
    api.get<Apoderado[]>('/people/guardians').then((res) => setGuardians(res.data))
  }

  function loadLinks(id = studentId) {
    if (!id) {
      setLinks([])
      return
    }
    api.get<Vinculo[]>(`/people/students/${id}/guardians`).then((res) => setLinks(res.data))
  }

  useEffect(() => {
    api.get<Student[]>('/students').then((res) => {
      setStudents(res.data)
      if (res.data[0]) setStudentId(String(res.data[0].id))
    })
    loadGuardians()
  }, [])

  useEffect(() => {
    loadLinks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId])

  function update(field: keyof GuardianFormState, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm(EMPTY_GUARDIAN)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Apoderado) {
    setForm({
      first_name: row.first_name,
      last_name: row.last_name,
      document_type: row.document_type,
      document_number: row.document_number,
      phone: row.phone ?? '',
      email: row.email ?? '',
      occupation: row.occupation ?? '',
      address: '',
      is_active: row.is_active,
      create_account: false,
      link_to_student: false,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  function openLink() {
    setLinkForm(EMPTY_LINK)
    setError('')
    setLinkOpen(true)
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    const editingRow = modal?.mode === 'edit' ? modal.row : null
    setBusy(true)
    setError('')
    try {
      if (editingRow) {
        // La dirección no viene en el listado: solo se envía si se escribe algo
        // para no borrar la registrada en la persona.
        const payload: Record<string, unknown> = {
          occupation: form.occupation || null,
          is_active: form.is_active,
          phone: form.phone || null,
          email: form.email || null,
        }
        if (form.address) payload.address = form.address
        await api.put(`/people/guardians/${editingRow.id}`, payload)
        setNotice(`Apoderado ${form.first_name} ${form.last_name} actualizado.`)
      } else {
        await api.post('/people/guardians', {
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          document_type: form.document_type,
          document_number: form.document_number.trim(),
          email: form.email || null,
          phone: form.phone || null,
          occupation: form.occupation || null,
          create_account: form.create_account,
          student_id: form.link_to_student && studentId ? Number(studentId) : null,
        })
        setNotice(`Apoderado ${form.first_name} ${form.last_name} registrado.`)
      }
      setForm(EMPTY_GUARDIAN)
      setModal(null)
      loadGuardians()
      loadLinks()
    } catch (err: unknown) {
      setError(
        detailOf(err, editingRow ? 'Error al actualizar el apoderado' : 'Error al registrar el apoderado'),
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleLink(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post(`/people/students/${studentId}/guardians`, {
        guardian_id: Number(linkForm.guardian_id),
        relationship: linkForm.relationship,
        is_primary_contact: linkForm.is_primary_contact,
        authorized_pickup: linkForm.authorized_pickup,
      })
      setNotice('Apoderado vinculado al estudiante.')
      setLinkForm(EMPTY_LINK)
      setLinkOpen(false)
      loadLinks()
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al vincular el apoderado'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmUnlink() {
    if (!pendingUnlink) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/people/students/${studentId}/guardians/${pendingUnlink.id}`)
      setNotice(`Apoderado ${pendingUnlink.last_name}, ${pendingUnlink.first_name} desvinculado del estudiante.`)
      setPendingUnlink(null)
      loadLinks()
    } catch (err: unknown) {
      setDeleteError(detailOf(err, 'No se pudo desvincular el apoderado del estudiante.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/people/guardians/${pendingDelete.id}`)
      setNotice(`Apoderado ${pendingDelete.last_name}, ${pendingDelete.first_name} eliminado.`)
      setPendingDelete(null)
      loadGuardians()
      loadLinks()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que el apoderado no esté vinculado a estudiantes.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  const editing = modal?.mode === 'edit' ? modal.row : null

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Apoderados del estudiante</h2>
        <div className="row">
          <label className="select-filter">
            Estudiante
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>
              ))}
            </select>
          </label>
          {isAdmin && (
            <button className="btn btn-primary" onClick={openLink}>
              <Icon name="users" size={16} /> Vincular apoderado
            </button>
          )}
        </div>
      </div>

      {links.length === 0 ? (
        <p className="muted">Este estudiante aún no tiene apoderados vinculados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Apoderado</th>
              <th>Parentesco</th>
              <th>Contacto principal</th>
              <th>Autorizado a recoger</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {links.map((l) => (
              <tr key={l.id}>
                <td>
                  <strong>{l.last_name}, {l.first_name}</strong>
                  <div className="muted">{l.username ? `cuenta: ${l.username}` : 'sin cuenta'}</div>
                </td>
                <td>{l.relationship}</td>
                <td>{l.is_primary_contact ? <span className="badge">Sí</span> : '—'}</td>
                <td>{l.authorized_pickup ? <span className="badge">Sí</span> : '—'}</td>
                {isAdmin && (
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn-icon danger"
                        onClick={() => setPendingUnlink(l)}
                        title="Desvincular"
                      >
                        <Icon name="close" size={14} /> Desvincular
                      </button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="toolbar">
        <h2>Apoderados registrados</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear apoderado
          </button>
        )}
      </div>
      {guardians.length === 0 ? (
        <p className="muted">Aún no hay apoderados registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Apoderado</th>
              <th>Documento</th>
              <th>Ocupación</th>
              <th>Contacto</th>
              <th>Cuenta</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {guardians.map((g) => (
              <tr key={g.id}>
                <td>
                  <strong>{g.last_name}, {g.first_name}</strong>
                  {g.is_active ? null : <span className="badge badge-warn"> Inactivo</span>}
                </td>
                <td>{g.document_type.toUpperCase()}: {g.document_number}</td>
                <td>{g.occupation ?? '—'}</td>
                <td>{g.email ?? g.phone ?? '—'}</td>
                <td>{g.username ?? '—'}</td>
                {isAdmin && (
                  <td>
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => openEdit(g)} title="Editar">
                        <Icon name="edit" size={14} /> Editar
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => setPendingDelete(g)}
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
      )}

      {/* Modal crear / editar apoderado */}
      <Modal
        open={modal !== null}
        title={editing ? 'Editar apoderado' : 'Nuevo apoderado'}
        description={
          editing
            ? `${editing.last_name}, ${editing.first_name}`
            : 'Registra al apoderado y, si quieres, vincúlalo al estudiante seleccionado.'
        }
        onClose={() => setModal(null)}
        size="lg"
      >
        <form onSubmit={handleSave} className="form-grid">
          {editing ? (
            <>
              <label>
                Ocupación
                <input value={form.occupation} onChange={(e) => update('occupation', e.target.value)} />
              </label>
              <label>
                Estado
                <select
                  value={form.is_active ? '1' : '0'}
                  onChange={(e) => update('is_active', e.target.value === '1')}
                >
                  <option value="1">Activo</option>
                  <option value="0">Inactivo</option>
                </select>
              </label>
              <label>
                Teléfono
                <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
              </label>
              <label>
                Correo
                <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
              </label>
              <label className="full">
                Dirección
                <input
                  placeholder="Déjalo vacío para conservar la actual"
                  value={form.address}
                  onChange={(e) => update('address', e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Nombres *
                <input value={form.first_name} onChange={(e) => update('first_name', e.target.value)} required />
              </label>
              <label>
                Apellidos *
                <input value={form.last_name} onChange={(e) => update('last_name', e.target.value)} required />
              </label>
              <label>
                Tipo de documento
                <select value={form.document_type} onChange={(e) => update('document_type', e.target.value)}>
                  {TIPO_DOC.map((d) => (
                    <option key={d} value={d}>{d.toUpperCase()}</option>
                  ))}
                </select>
              </label>
              <label>
                N° de documento *
                <input value={form.document_number} onChange={(e) => update('document_number', e.target.value)} required />
              </label>
              <label>
                Teléfono
                <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
              </label>
              <label>
                Correo
                <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
              </label>
              <label className="full">
                Ocupación
                <input value={form.occupation} onChange={(e) => update('occupation', e.target.value)} />
              </label>
              <label className="check full">
                <input
                  type="checkbox"
                  checked={form.link_to_student}
                  onChange={(e) => update('link_to_student', e.target.checked)}
                />
                Vincular al estudiante seleccionado
              </label>
              <label className="check full">
                <input
                  type="checkbox"
                  checked={form.create_account}
                  onChange={(e) => update('create_account', e.target.checked)}
                />
                Crear cuenta de usuario (usuario: documento, clave: 123456)
              </label>
            </>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : editing ? 'Guardar cambios' : 'Registrar apoderado'}
          </button>
        </form>
      </Modal>

      {/* Modal vincular apoderado existente */}
      <Modal
        open={linkOpen}
        title="Vincular apoderado existente"
        description="Relaciona un apoderado ya registrado con el estudiante seleccionado."
        onClose={() => setLinkOpen(false)}
      >
        <form onSubmit={handleLink} className="form-grid">
          <label className="full">
            Apoderado *
            <select
              value={linkForm.guardian_id}
              onChange={(e) => setLinkForm({ ...linkForm, guardian_id: e.target.value })}
              required
            >
              <option value="">Seleccionar…</option>
              {guardians
                .filter((g) => !links.some((l) => l.id === g.id))
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.last_name}, {g.first_name} — {g.document_number}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Parentesco
            <input
              value={linkForm.relationship}
              onChange={(e) => setLinkForm({ ...linkForm, relationship: e.target.value })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={linkForm.is_primary_contact}
              onChange={(e) => setLinkForm({ ...linkForm, is_primary_contact: e.target.checked })}
            />
            Contacto principal
          </label>
          <label className="check full">
            <input
              type="checkbox"
              checked={linkForm.authorized_pickup}
              onChange={(e) => setLinkForm({ ...linkForm, authorized_pickup: e.target.checked })}
            />
            Autorizado a recoger al estudiante
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Vinculando…' : 'Vincular apoderado'}
          </button>
        </form>
      </Modal>

      {/* Confirmación de desvinculación */}
      <ConfirmDialog
        open={pendingUnlink !== null}
        title="Desvincular apoderado"
        message={
          pendingUnlink ? (
            <>
              ¿Seguro de desvincular a <strong>{pendingUnlink.last_name}, {pendingUnlink.first_name}</strong>{' '}
              del estudiante? El apoderado seguirá registrado en el sistema.
            </>
          ) : null
        }
        confirmLabel="Desvincular"
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          setPendingUnlink(null)
          setDeleteError('')
        }}
        onConfirm={confirmUnlink}
      />

      {/* Confirmación de borrado */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar apoderado"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar a <strong>{pendingDelete.last_name}, {pendingDelete.first_name}</strong>?{' '}
              Se desvincula de todos los estudiantes representados.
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

/* ── Lista de espera (Fase D) ─────────────────────────────────────── */
function WaitlistTab({ isAdmin }: { isAdmin: boolean }) {
  const [salons, setSalons] = useState<SalonOpt[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [salonId, setSalonId] = useState('')
  const [items, setItems] = useState<WaitlistEntry[]>([])
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({ student_id: '', salon_id: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [warn, setWarn] = useState('')
  const [pendingDelete, setPendingDelete] = useState<WaitlistEntry | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    api.get<SalonOpt[]>('/academic/salons').then((res) => {
      setSalons(res.data)
      setSalonId((current) => current || (res.data[0] ? String(res.data[0].id) : ''))
    })
    if (isAdmin) api.get<Student[]>('/students').then((res) => setStudents(res.data))
  }, [isAdmin])

  function load(sid: string) {
    api
      .get<WaitlistEntry[]>('/students/waitlist', {
        params: sid ? { salon_id: sid } : {},
      })
      .then((res) => setItems(res.data))
  }

  useEffect(() => {
    load(salonId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salonId])

  function openCreate() {
    setForm({ student_id: '', salon_id: salonId || (salons[0] ? String(salons[0].id) : '') })
    setError('')
    setModal(true)
  }

  /**
   * La cola se alimenta de la propia matrícula: `POST /students/enrollments`
   * encola al estudiante cuando el salón está lleno y devuelve su posición
   * (respuesta `created: false` + `message`).
   */
  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setWarn('')
    const salon = salons.find((s) => s.id === Number(form.salon_id))
    if (!salon) {
      setBusy(false)
      setError('Selecciona un salón')
      return
    }
    if (!salon.program_id) {
      setBusy(false)
      setError('El salón seleccionado no tiene un programa académico asociado')
      return
    }
    try {
      const res = await api.post<EnrollResponse>('/students/enrollments', {
        student_id: Number(form.student_id),
        period_id: salon.period_id,
        program_id: salon.program_id,
        grade_id: salon.grade_id,
        section_id: salon.section_id,
        salon_id: salon.id,
        status: 'activo',
      })
      if (res.data.created) {
        setNotice(
          `El salón tenía cupo: la matrícula de ${
            students.find((s) => s.id === Number(form.student_id))?.first_name ?? 'el estudiante'
          } se creó correctamente.`,
        )
      } else {
        setWarn(res.data.message)
      }
      setModal(false)
      load(salonId)
    } catch (err: unknown) {
      setError(detailOf(err, 'No se pudo registrar la solicitud de cupo'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmWithdraw() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/students/waitlist/${pendingDelete.id}`)
      setNotice(`Se retiró a ${pendingDelete.student_name} de la lista de espera.`)
      setPendingDelete(null)
      load(salonId)
    } catch (err: unknown) {
      setDeleteError(detailOf(err, 'No se pudo retirar al estudiante de la lista de espera.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  const statusLabel = (s: string) =>
    s === 'esperando' ? 'Esperando cupo' : s === 'admitido' ? 'Admitido' : 'Retirado'

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}
      {warn && <p className="warn">{warn}</p>}

      <p className="muted">
        Cuando un salón está lleno, la matrícula se registra aquí con su posición en
        la cola. Al liberarse un cupo (matrícula retirada o finalizada), el primer
        estudiante de la lista puede ser admitido.
      </p>
      <div className="toolbar">
        <h2>Lista de espera</h2>
        <div className="row">
          <label className="select-filter">
            Salón
            <select value={salonId} onChange={(e) => setSalonId(e.target.value)}>
              <option value="">— Todos los salones —</option>
              {salons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.period_name} · {s.grade_name}
                  {s.section_name ? ` · ${s.section_name}` : ''} ({s.occupancy}/{s.capacity})
                </option>
              ))}
            </select>
          </label>
          {isAdmin && (
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon name="plus" size={16} /> Solicitar cupo
            </button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <p className="muted">No hay estudiantes en lista de espera para la selección.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Posición</th>
              <th>Estudiante</th>
              <th>Salón</th>
              <th>Estado</th>
              <th>Solicitado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((w) => (
              <tr key={w.id}>
                <td><strong>#{w.position}</strong></td>
                <td>{w.student_name}</td>
                <td>{w.salon_name}</td>
                <td>{statusLabel(w.status)}</td>
                <td>{new Date(w.requested_at).toLocaleString()}</td>
                {isAdmin && (
                  <td>
                    <div className="row-actions">
                      <button
                        className="btn-icon danger"
                        onClick={() => setPendingDelete(w)}
                        title="Retirar de la lista"
                      >
                        <Icon name="trash" size={14} /> Retirar
                      </button>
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
        title="Solicitar cupo en salón"
        description="Si el salón tiene cupos disponibles se crea la matrícula; si está lleno, el estudiante entra a la lista de espera con su posición."
        onClose={() => setModal(false)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            Estudiante *
            <select
              value={form.student_id}
              onChange={(e) => setForm({ ...form, student_id: e.target.value })}
              required
            >
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.last_name}, {s.first_name} — {s.document_number}
                </option>
              ))}
            </select>
          </label>
          <label className="full">
            Salón *
            <select
              value={form.salon_id}
              onChange={(e) => setForm({ ...form, salon_id: e.target.value })}
              required
            >
              <option value="">Seleccionar…</option>
              {salons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.period_name} · {s.grade_name}
                  {s.section_name ? ` · ${s.section_name}` : ''} ({s.occupancy}/{s.capacity})
                </option>
              ))}
            </select>
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Registrando…' : 'Solicitar cupo'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Retirar de la lista de espera"
        message={
          pendingDelete ? (
            <>
              ¿Retirar a <strong>{pendingDelete.student_name}</strong> de la lista de espera de{' '}
              {pendingDelete.salon_name} (posición #{pendingDelete.position})?
            </>
          ) : null
        }
        confirmLabel="Retirar"
        busy={deleteBusy}
        error={deleteError}
        onCancel={() => {
          setPendingDelete(null)
          setDeleteError('')
        }}
        onConfirm={confirmWithdraw}
      />
    </div>
  )
}

/* ── Expedientes de egreso (Fase H) ───────────────────────────────── */
function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function EgresoTab({ isAdmin }: { isAdmin: boolean }) {
  const [graduations, setGraduations] = useState<Graduation[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([])
  const [modal, setModal] = useState(false)
  const [form, setForm] = useState({
    student_id: '',
    period_id: '',
    tipo: 'EGRESO',
    fecha: todayISO(),
    motivo: '',
  })
  const [result, setResult] = useState<Graduation | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function load() {
    api.get<Graduation[]>('/graduations').then((res) => setGraduations(res.data))
  }
  useEffect(() => {
    load()
    api.get<Student[]>('/students').then((res) => setStudents(res.data))
    api
      .get<Array<{ id: number; name: string }>>('/academic/subjects')
      .then((res) => setSubjects(res.data))
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      setForm((f) => ({ ...f, period_id: active ? String(active.id) : '' }))
    })
  }, [])

  const subjectName = (id: number) => subjects.find((s) => s.id === id)?.name ?? `Curso #${id}`
  const periodName = (id: number | null) => periods.find((p) => p.id === id)?.name ?? '—'

  function openCreate() {
    setError('')
    setModal(true)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage(''); setResult(null)
    try {
      const enrs = await api.get<Enrollment[]>('/students/enrollments/list', {
        params: { student_id: Number(form.student_id) },
      })
      const enr = enrs.data.find((en) => en.period_id === Number(form.period_id))
      if (!enr) {
        setError('El estudiante no tiene matrícula en el período seleccionado')
        return
      }
      const out = await api.post<Graduation>('/graduations', {
        enrollment_id: enr.id,
        tipo: form.tipo,
        fecha: form.fecha || todayISO(),
        motivo: form.motivo || null,
      })
      setResult(out.data)
      setMessage('Expediente registrado y promedio calculado.')
      setModal(false)
      load()
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al registrar el egreso'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      {message && <p className="ok">{message}</p>}

      <div className="toolbar">
        <h2>Expedientes de egreso</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Registrar egreso
          </button>
        )}
      </div>

      {result && (
        <div className="card">
          <h3 className="full">📄 Informe de egreso — {result.estudiante}</h3>
          <p className="muted full">Período {periodName(result.period_id)} · {result.fecha} · {result.tipo}</p>
          <div className="row full">
            <div className="stat">
              <strong>{result.promedio_final ?? '—'}</strong>
              <span>Promedio ponderado</span>
            </div>
            <div className="stat">
              <strong>{result.creditos_aprobados}</strong>
              <span>Créditos aprobados</span>
            </div>
            <div className="stat">
              <strong>{result.creditos_totales ?? '—'}</strong>
              <span>Créditos del plan</span>
            </div>
            <div className="stat">
              <strong>{result.matricula_marcada_egresada ? 'Sí' : 'No'}</strong>
              <span>Matrícula marcada egresada</span>
            </div>
          </div>
          {result.detalle_cursos && result.detalle_cursos.length > 0 ? (
            <table className="full">
              <thead>
                <tr>
                  <th>Curso</th>
                  <th>Promedio</th>
                  <th>Créditos</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {result.detalle_cursos.map((d) => (
                  <tr key={d.subject_id}>
                    <td>{subjectName(d.subject_id)}</td>
                    <td>{d.promedio ?? '—'}</td>
                    <td>{d.creditos}</td>
                    <td>{d.aprobado ? <span className="badge">Aprobado</span> : 'No aprobado'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted full">El estudiante no tiene cursos inscritos o notas registradas.</p>
          )}
        </div>
      )}

      {graduations.length === 0 ? (
        <p className="muted">Aún no hay expedientes de egreso.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Estudiante</th>
              <th>Período</th>
              <th>Tipo</th>
              <th>Fecha</th>
              <th>Promedio</th>
              <th>Créditos aprob.</th>
              <th>Motivo</th>
            </tr>
          </thead>
          <tbody>
            {graduations.map((g) => (
              <tr key={g.id}>
                <td>{g.estudiante ?? `#${g.enrollment_id}`}</td>
                <td>{periodName(g.period_id)}</td>
                <td>{g.tipo}</td>
                <td>{g.fecha}</td>
                <td><strong>{g.promedio_final ?? '—'}</strong></td>
                <td>{g.creditos_aprobados}</td>
                <td>{g.motivo ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Modal
        open={modal}
        title="Registrar expediente de egreso"
        description="Calcula el promedio ponderado de la matrícula del período seleccionado."
        onClose={() => setModal(false)}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Estudiante *
            <select
              value={form.student_id}
              onChange={(e) => setForm({ ...form, student_id: e.target.value })}
              required
            >
              <option value="">Seleccionar…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.last_name}, {s.first_name}</option>
              ))}
            </select>
          </label>
          <label>
            Período *
            <select
              value={form.period_id}
              onChange={(e) => setForm({ ...form, period_id: e.target.value })}
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Tipo *
            <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
              {TIPOS_EGRESO.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>
          <label>
            Fecha *
            <input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} required />
          </label>
          <label className="full">
            Motivo
            <input value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Calculando…' : 'Calcular y registrar egreso'}
          </button>
        </form>
      </Modal>
    </div>
  )
}
