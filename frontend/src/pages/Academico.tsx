import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
import { hasAnyPermission } from '../lib/access'

interface Institution {
  id: number
  name: string
  type: string
}

interface Program {
  id: number
  institution_id: number
  name: string
  kind: string
  code: string | null
  is_active: boolean
}

interface Period {
  id: number
  name: string
  is_active: boolean
}

interface Grade {
  id: number
  program_id: number
  name: string
  order_index: number
  is_active: boolean
}

interface Section {
  id: number
  grade_id: number
  name: string
  is_active: boolean
}

interface Subject {
  id: number
  institution_id: number
  name: string
  code: string | null
  program_id: number | null
  grade_id: number | null
  credits: number
  weekly_hours: number
  is_active: boolean
}

interface PlanCourse {
  id: number
  subject_id: number
  subject_name: string
  credits: number
  is_required: boolean
  order_index: number
}

interface Plan {
  id: number
  program_id: number
  name: string
  description: string | null
  total_credits: number
  is_active: boolean
  courses: PlanCourse[]
}

interface Classroom {
  id: number
  name: string
  capacity: number
  notes: string | null
  is_active: boolean
}

interface Salon {
  id: number
  period_id: number
  period_name: string
  program_id: number | null
  program_name: string
  grade_id: number
  grade_name: string
  section_id: number | null
  section_name: string | null
  classroom_id: number | null
  classroom_name: string | null
  shift: string | null
  capacity: number
  occupancy: number
  is_active: boolean
}

type Tab =
  | 'programas'
  | 'grados'
  | 'secciones'
  | 'materias'
  | 'planes'
  | 'salones'
  | 'aulas'

/** Estado del modal CRUD: creación o edición de una fila concreta. */
type CrudModal<T> = { mode: 'create' } | { mode: 'edit'; row: T } | null

/** Extrae el `detail` del backend (409 del handler global de IntegrityError). */
function detailOf(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { detail?: string } } }
  return e.response?.data?.detail ?? fallback
}

const SHIFT_LABEL: Record<string, string> = {
  manana: 'Mañana',
  tarde: 'Tarde',
  noche: 'Noche',
}

function shiftLabel(shift: string | null): string {
  return (shift && SHIFT_LABEL[shift]) || '—'
}

function useInstitution() {
  const [institution, setInstitution] = useState<Institution | null>(null)
  useEffect(() => {
    api
      .get<Institution>('/institutions/current')
      .then((res) => setInstitution(res.data))
      .catch(() => setInstitution(null))
  }, [])
  return institution
}

export default function Academico() {
  const institution = useInstitution()
  const { user } = useAuth()
  const isAdmin = hasAnyPermission(user, ['periodos:gestionar', 'cursos:gestionar', 'salones:gestionar'])
  const [tab, setTab] = useState<Tab>('programas')

  const esUniversidad = institution?.type === 'universidad'

  const tabLabels: Record<Tab, string> = {
    programas: esUniversidad ? 'Carreras' : 'Niveles',
    grados: esUniversidad ? 'Semestres / Ciclos' : 'Grados',
    secciones: 'Secciones',
    materias: 'Materias',
    planes: 'Planes de estudio',
    salones: 'Salones',
    aulas: 'Aulas',
  }

  return (
    <div className="module-page">
      <PageHeader
        icon="book"
        eyebrow="Administración académica"
        title="Estructura académica"
        description={esUniversidad
          ? 'Organiza las carreras, sus ciclos y las materias con créditos.'
          : 'Organiza los niveles, grados, secciones y las materias del colegio.'}
      />

      <div className="tabs">
        {(Object.keys(tabLabels) as Tab[]).map((t) => (
          <button
            key={t}
            className={tab === t ? 'active' : ''}
            onClick={() => setTab(t)}
          >
            {tabLabels[t]}
          </button>
        ))}
      </div>

      {tab === 'programas' && <ProgramasTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'grados' && <GradosTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'secciones' && <SeccionesTab isAdmin={isAdmin} />}
      {tab === 'materias' && <MateriasTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'planes' && <PlanesTab isAdmin={isAdmin} />}
      {tab === 'salones' && <SalonesTab isAdmin={isAdmin} esUniversidad={esUniversidad} />}
      {tab === 'aulas' && <AulasTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Programas (carreras o niveles) ─────────────────────────────── */
function ProgramasTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [items, setItems] = useState<Program[]>([])
  const EMPTY = { name: '', kind: esUniversidad ? 'carrera' : 'nivel', code: '', is_active: true }
  const [form, setForm] = useState(EMPTY)
  const [modal, setModal] = useState<CrudModal<Program>>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Program | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load() {
    api.get<Program[]>('/academic/programs').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  function openCreate() {
    setForm(EMPTY)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Program) {
    setForm({ name: row.name, kind: row.kind, code: row.code ?? '', is_active: row.is_active })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      name: form.name,
      kind: form.kind,
      code: form.code || null,
      is_active: form.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/academic/programs/${modal.row.id}`, payload)
        setNotice(`Programa ${payload.name} actualizado.`)
      } else {
        await api.post('/academic/programs', payload)
        setNotice(`Programa ${payload.name} creado.`)
      }
      setModal(null)
      load()
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar el programa académico'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/programs/${pendingDelete.id}`)
      setNotice(`Programa ${pendingDelete.name} eliminado.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga grados, materias, planes o salones asociados.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>{esUniversidad ? 'Carreras' : 'Niveles'} registrados</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear {esUniversidad ? 'carrera' : 'nivel'}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay programas académicos.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Código</th>
                <th>Estado</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.code ?? '—'}</td>
                  <td>{p.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
                  {isAdmin && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(p)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
                        </button>
                        <button
                          className="btn-icon danger"
                          onClick={() => setPendingDelete(p)}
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
        </div>
      )}

      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? `Nuevo ${esUniversidad ? 'programo' : 'nivel'}` : `Editar ${esUniversidad ? 'programo' : 'nivel'}`}
        description={
          modal?.mode === 'edit'
            ? modal.row.name
            : 'Los programas agrupan grados, materias, planes de estudio y salones.'
        }
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            Nombre *
            <input
              placeholder={esUniversidad ? 'Ej.: Ingeniería de Sistemas' : 'Ej.: Educación Primaria'}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label>
            Código
            <input
              placeholder="Ej.: IS-01"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
            />
          </label>
          {modal?.mode === 'edit' && (
            <label>
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar programa académico"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar <strong>{pendingDelete.name}</strong>? No se eliminará si
              tiene grados, materias, planes de estudio o salones asociados.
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

/* ── Grados (semestres/ciclos o grados escolares) ───────────────── */
function GradosTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [items, setItems] = useState<Grade[]>([])
  const [programId, setProgramId] = useState('')
  const EMPTY = { program_id: '', name: '', order_index: '1', is_active: true }
  const [form, setForm] = useState(EMPTY)
  const [modal, setModal] = useState<CrudModal<Grade>>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Grade | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load(pid = programId) {
    if (!pid) {
      setItems([])
      return
    }
    api.get<Grade[]>('/academic/grades', { params: { program_id: pid } }).then((res) => setItems(res.data))
  }

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setProgramId((current) =>
        res.data.some((p) => String(p.id) === current)
          ? current
          : res.data[0]
            ? String(res.data[0].id)
            : '',
      )
    })
  }, [])

  useEffect(() => {
    load(programId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId])

  const programaActivo = programs.find((p) => String(p.id) === programId)

  function openCreate() {
    setForm({ ...EMPTY, program_id: programId })
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Grade) {
    setForm({
      program_id: String(row.program_id),
      name: row.name,
      order_index: String(row.order_index),
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      program_id: Number(form.program_id),
      name: form.name,
      order_index: Number(form.order_index),
      is_active: form.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/academic/grades/${modal.row.id}`, payload)
        setNotice(`Grado ${payload.name} actualizado.`)
      } else {
        await api.post('/academic/grades', payload)
        setNotice(`Grado ${payload.name} creado.`)
      }
      setModal(null)
      setProgramId(form.program_id)
      load(form.program_id)
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar el grado'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/grades/${pendingDelete.id}`)
      setNotice(`Grado ${pendingDelete.name} eliminado.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga secciones, materias ni salones asociados.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {esUniversidad ? 'Carrera' : 'Nivel'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.length === 0 && <option value="">— Sin programas —</option>}
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>{esUniversidad ? 'Semestres / ciclos' : 'Grados'} de {programaActivo?.name ?? '…'}</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate} disabled={!programId}>
            <Icon name="plus" size={16} /> Crear grado
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay grados para este programa.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Nombre</th>
                <th>Estado</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((g) => (
                <tr key={g.id}>
                  <td>{g.order_index}</td>
                  <td>{g.name}</td>
                  <td>{g.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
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
        </div>
      )}

      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nuevo grado' : 'Editar grado'}
        description={
          modal?.mode === 'edit'
            ? modal.row.name
            : 'El grado depende del programa seleccionado (semestre, ciclo o grado escolar).'
        }
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            {esUniversidad ? 'Carrera / nivel' : 'Nivel'} *
            <select
              value={form.program_id}
              onChange={(e) => setForm((f) => ({ ...f, program_id: e.target.value }))}
              required
            >
              <option value="">Seleccionar…</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Nombre *
            <input
              placeholder={esUniversidad ? 'Ej.: Semestre I' : 'Ej.: 1° Grado'}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label>
            Orden
            <input
              type="number"
              min="1"
              value={form.order_index}
              onChange={(e) => setForm((f) => ({ ...f, order_index: e.target.value }))}
            />
          </label>
          {modal?.mode === 'edit' && (
            <label className="full">
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear grado'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar grado"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar <strong>{pendingDelete.name}</strong>? No se eliminará si
              tiene secciones, materias o salones asociados.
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

/* ── Secciones ──────────────────────────────────────────────────── */
function SeccionesTab({ isAdmin }: { isAdmin: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [items, setItems] = useState<Section[]>([])
  const [programId, setProgramId] = useState('')
  const [gradeId, setGradeId] = useState('')
  const EMPTY = { grade_id: '', name: '', is_active: true }
  const [form, setForm] = useState(EMPTY)
  const [modalProgram, setModalProgram] = useState('')
  const [modalGrades, setModalGrades] = useState<Grade[]>([])
  const [modal, setModal] = useState<CrudModal<Section>>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Section | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load(gid = gradeId) {
    if (!gid) {
      setItems([])
      return
    }
    api.get<Section[]>('/academic/sections', { params: { grade_id: gid } }).then((res) => setItems(res.data))
  }

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setProgramId((current) =>
        res.data.some((p) => String(p.id) === current)
          ? current
          : res.data[0]
            ? String(res.data[0].id)
            : '',
      )
    })
  }, [])

  useEffect(() => {
    if (!programId) {
      setGrades([])
      setGradeId('')
      return
    }
    api.get<Grade[]>('/academic/grades', { params: { program_id: programId } }).then((res) => {
      setGrades(res.data)
      setGradeId((current) =>
        res.data.some((g) => String(g.id) === current)
          ? current
          : res.data[0]
            ? String(res.data[0].id)
            : '',
      )
    })
  }, [programId])

  useEffect(() => {
    load(gradeId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gradeId])

  // Cascada propia del modal: programa → grados disponibles para la sección.
  useEffect(() => {
    if (!modalProgram) {
      setModalGrades([])
      return
    }
    api.get<Grade[]>('/academic/grades', { params: { program_id: modalProgram } }).then((res) => {
      setModalGrades(res.data)
      setForm((f) =>
        res.data.some((g) => String(g.id) === f.grade_id)
          ? f
          : { ...f, grade_id: res.data[0] ? String(res.data[0].id) : '' },
      )
    })
  }, [modalProgram])

  const gradoActivo = grades.find((g) => String(g.id) === gradeId)

  function openCreate() {
    setModalProgram(programId)
    setForm({ ...EMPTY, grade_id: gradeId })
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Section) {
    const grado = grades.find((g) => g.id === row.grade_id)
    setModalProgram(String(grado?.program_id ?? programId))
    setForm({ grade_id: String(row.grade_id), name: row.name, is_active: row.is_active })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      grade_id: Number(form.grade_id),
      name: form.name,
      is_active: form.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/academic/sections/${modal.row.id}`, payload)
        setNotice(`Sección ${payload.name} actualizada.`)
      } else {
        await api.post('/academic/sections', payload)
        setNotice(`Sección ${payload.name} creada.`)
      }
      setModal(null)
      setGradeId(form.grade_id)
      load(form.grade_id)
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar la sección'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/sections/${pendingDelete.id}`)
      setNotice(`Sección ${pendingDelete.name} eliminada.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga salones o matriculas asociadas.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Nivel
          <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
            {programs.length === 0 && <option value="">— Sin programas —</option>}
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          Grado
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
            {grades.length === 0 && <option value="">— Sin grados —</option>}
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
      </div>

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Secciones de {gradoActivo?.name ?? '…'}</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate} disabled={!gradeId}>
            <Icon name="plus" size={16} /> Crear sección
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay secciones para este grado.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Sección</th>
                <th>Estado</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
                  {isAdmin && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(s)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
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
        </div>
      )}

      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nueva sección' : 'Editar sección'}
        description="La sección depende del grado, y el grado del programa o nivel."
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Nivel
            <select
              value={modalProgram}
              onChange={(e) => setModalProgram(e.target.value)}
            >
              <option value="">Seleccionar…</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Grado *
            <select
              value={form.grade_id}
              onChange={(e) => setForm((f) => ({ ...f, grade_id: e.target.value }))}
              required
            >
              <option value="">Seleccionar…</option>
              {modalGrades.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Nombre (letra o paralelo) *
            <input
              placeholder="Ej.: A, B, C, Única"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          {modal?.mode === 'edit' && (
            <label className="full">
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear sección'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar sección"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar la sección <strong>{pendingDelete.name}</strong>? No se
              eliminará si tiene salones o matriculas asociadas.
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

/* ── Materias ───────────────────────────────────────────────────── */
function MateriasTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [items, setItems] = useState<Subject[]>([])
  const [programId, setProgramId] = useState('')
  const EMPTY = { name: '', code: '', program_id: '', credits: '0', weekly_hours: '0', is_active: true }
  const [form, setForm] = useState(EMPTY)
  const [modal, setModal] = useState<CrudModal<Subject>>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Subject | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load(pid = programId) {
    if (!pid) {
      setItems([])
      return
    }
    api.get<Subject[]>('/academic/subjects', { params: { program_id: pid } }).then((res) => setItems(res.data))
  }

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setProgramId((current) =>
        res.data.some((p) => String(p.id) === current)
          ? current
          : res.data[0]
            ? String(res.data[0].id)
            : '',
      )
    })
  }, [])

  useEffect(() => {
    load(programId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId])

  const programaActivo = programs.find((p) => String(p.id) === programId)

  function openCreate() {
    setForm({ ...EMPTY, program_id: programId })
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Subject) {
    setForm({
      name: row.name,
      code: row.code ?? '',
      program_id: String(row.program_id ?? programId),
      credits: String(row.credits),
      weekly_hours: String(row.weekly_hours),
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      name: form.name,
      code: form.code || null,
      program_id: Number(form.program_id),
      credits: Number(form.credits),
      weekly_hours: Number(form.weekly_hours),
      is_active: form.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/academic/subjects/${modal.row.id}`, payload)
        setNotice(`Materia ${payload.name} actualizada.`)
      } else {
        await api.post('/academic/subjects', payload)
        setNotice(`Materia ${payload.name} creada.`)
      }
      setModal(null)
      setProgramId(form.program_id)
      load(form.program_id)
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar la materia'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/subjects/${pendingDelete.id}`)
      setNotice(`Materia ${pendingDelete.name} eliminada.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga cursos, salones o matriculas asociadas.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {esUniversidad ? 'Carrera' : 'Nivel'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.length === 0 && <option value="">— Sin programas —</option>}
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Materias de {programaActivo?.name ?? '…'}</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate} disabled={!programId}>
            <Icon name="plus" size={16} /> Crear materia
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay materias para este programa.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Materia</th>
                <th>Código</th>
                {esUniversidad && <th>Créditos</th>}
                <th>Horas</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.code ?? '—'}</td>
                  {esUniversidad && <td>{s.credits}</td>}
                  <td>{s.weekly_hours}</td>
                  {isAdmin && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(s)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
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
        </div>
      )}

      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nueva materia' : 'Editar materia'}
        description="La materia pertenece al programa o nivel seleccionado."
        onClose={() => setModal(null)}
        size="lg"
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            {esUniversidad ? 'Carrera' : 'Nivel'} *
            <select
              value={form.program_id}
              onChange={(e) => setForm((f) => ({ ...f, program_id: e.target.value }))}
              required
            >
              <option value="">Seleccionar…</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Matemática II"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label>
            Código
            <input
              placeholder="Ej.: MAT-102"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
            />
          </label>
          {esUniversidad && (
            <label>
              Créditos
              <input
                type="number"
                min="0"
                value={form.credits}
                onChange={(e) => setForm((f) => ({ ...f, credits: e.target.value }))}
              />
            </label>
          )}
          <label>
            Horas semanales
            <input
              type="number"
              min="0"
              step="0.5"
              value={form.weekly_hours}
              onChange={(e) => setForm((f) => ({ ...f, weekly_hours: e.target.value }))}
            />
          </label>
          {modal?.mode === 'edit' && (
            <label>
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear materia'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar materia"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar la materia <strong>{pendingDelete.name}</strong>? No se
              eliminará si ya forma parte de un plan, tiene salones o matriculas asociadas.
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

/* ── Planes de estudio (malla curricular) ───────────────────────── */
function PlanesTab({ isAdmin }: { isAdmin: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [items, setItems] = useState<Plan[]>([])
  const [programId, setProgramId] = useState('')
  const EMPTY = { program_id: '', name: '', description: '', total_credits: '0', is_active: true }
  const [form, setForm] = useState(EMPTY)
  const [modal, setModal] = useState<CrudModal<Plan>>(null)
  const [courseModal, setCourseModal] = useState<{ plan: Plan } | null>(null)
  const [courseForm, setCourseForm] = useState({ subject_id: '', credits: '', is_required: true })
  const [courseBusy, setCourseBusy] = useState(false)
  const [courseError, setCourseError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Plan | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [pendingCourse, setPendingCourse] = useState<{ plan: Plan; course: PlanCourse } | null>(null)
  const [courseDeleteBusy, setCourseDeleteBusy] = useState(false)
  const [courseDeleteError, setCourseDeleteError] = useState('')

  function loadPlans(pid = programId) {
    if (!pid) {
      setItems([])
      return
    }
    api.get<Plan[]>('/academic/plans', { params: { program_id: pid } }).then((res) => setItems(res.data))
  }

  function loadSubjects(pid = programId) {
    if (!pid) {
      setSubjects([])
      return
    }
    api.get<Subject[]>('/academic/subjects', { params: { program_id: pid } }).then((res) => setSubjects(res.data))
  }

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setProgramId((current) =>
        res.data.some((p) => String(p.id) === current)
          ? current
          : res.data[0]
            ? String(res.data[0].id)
            : '',
      )
    })
  }, [])

  useEffect(() => {
    loadSubjects(programId)
    loadPlans(programId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId])

  const programaActivo = programs.find((p) => String(p.id) === programId)
  const disponibles = courseModal
    ? subjects.filter((s) => !courseModal.plan.courses.some((c) => c.subject_id === s.id))
    : []

  function openCreate() {
    setForm({ ...EMPTY, program_id: programId })
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Plan) {
    setForm({
      program_id: String(row.program_id),
      name: row.name,
      description: row.description ?? '',
      total_credits: String(row.total_credits),
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      program_id: Number(form.program_id),
      name: form.name,
      description: form.description || null,
      total_credits: Number(form.total_credits),
      is_active: form.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/academic/plans/${modal.row.id}`, payload)
        setNotice(`Plan ${payload.name} actualizado.`)
      } else {
        await api.post('/academic/plans', payload)
        setNotice(`Plan ${payload.name} creado.`)
      }
      setModal(null)
      setProgramId(form.program_id)
      loadSubjects(form.program_id)
      loadPlans(form.program_id)
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar el plan de estudios'))
    } finally {
      setBusy(false)
    }
  }

  function openCourse(plan: Plan) {
    setCourseForm({ subject_id: '', credits: '', is_required: true })
    setCourseError('')
    setCourseModal({ plan })
  }

  async function handleCourseSubmit(e: FormEvent) {
    e.preventDefault()
    if (!courseModal) return
    setCourseBusy(true)
    setCourseError('')
    try {
      await api.post(`/academic/plans/${courseModal.plan.id}/courses`, {
        subject_id: Number(courseForm.subject_id),
        credits: courseForm.credits ? Number(courseForm.credits) : null,
        is_required: courseForm.is_required,
      })
      setNotice(`Curso agregado al plan ${courseModal.plan.name}.`)
      setCourseModal(null)
      loadPlans()
    } catch (err: unknown) {
      setCourseError(detailOf(err, 'Error al agregar el curso al plan'))
    } finally {
      setCourseBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/plans/${pendingDelete.id}`)
      setNotice(`Plan ${pendingDelete.name} eliminado.`)
      setPendingDelete(null)
      loadPlans()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga cursos o datos asociados.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  async function confirmCourseDelete() {
    if (!pendingCourse) return
    setCourseDeleteBusy(true)
    setCourseDeleteError('')
    try {
      await api.delete(`/academic/plans/${pendingCourse.plan.id}/courses/${pendingCourse.course.id}`)
      setNotice(`Curso ${pendingCourse.course.subject_name} quitado del plan ${pendingCourse.plan.name}.`)
      setPendingCourse(null)
      loadPlans()
    } catch (err: unknown) {
      setCourseDeleteError(
        detailOf(err, 'No se pudo quitar el curso del plan. Intenta nuevamente.'),
      )
    } finally {
      setCourseDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {programaActivo?.kind === 'nivel' ? 'Nivel' : 'Programa'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.length === 0 && <option value="">— Sin programas —</option>}
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Planes de estudio</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate} disabled={!programId}>
            <Icon name="plus" size={16} /> Crear plan
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay planes para este programa.</p>
      ) : (
        items.map((plan) => (
          <div key={plan.id} className="card">
            <div className="row space-between">
              <h4>
                {plan.name}{' '}
                <span className="badge">{plan.total_credits} créditos</span>{' '}
                {plan.is_active ? '' : <span className="badge badge-warn"> Inactivo</span>}
              </h4>
              {isAdmin && (
                <div className="row-actions">
                  <button className="btn-icon" onClick={() => openCourse(plan)} title="Agregar curso">
                    <Icon name="plus" size={14} /> Agregar curso
                  </button>
                  <button className="btn-icon" onClick={() => openEdit(plan)} title="Editar plan">
                    <Icon name="edit" size={14} /> Editar
                  </button>
                  <button
                    className="btn-icon danger"
                    onClick={() => setPendingDelete(plan)}
                    title="Eliminar plan"
                  >
                    <Icon name="trash" size={14} /> Eliminar
                  </button>
                </div>
              )}
            </div>
            {plan.description && <p className="muted">{plan.description}</p>}
            {plan.courses.length === 0 ? (
              <p className="muted">Este plan aún no tiene cursos.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Materia</th>
                    <th>Créditos</th>
                    <th>Tipo</th>
                    {isAdmin && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {plan.courses.map((c) => (
                    <tr key={c.id}>
                      <td>{c.order_index}</td>
                      <td>{c.subject_name}</td>
                      <td>{c.credits}</td>
                      <td>{c.is_required ? 'Obligatorio' : 'Electivo'}</td>
                      {isAdmin && (
                        <td>
                          <div className="row-actions">
                            <button
                              className="btn-icon danger"
                              onClick={() => setPendingCourse({ plan, course: c })}
                              title="Quitar del plan"
                            >
                              <Icon name="trash" size={14} /> Quitar
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))
      )}

      {/* Plan de estudios: crear / editar */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nuevo plan de estudios' : 'Editar plan de estudios'}
        description="El plan de estudios pertenece a un programa o nivel."
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label className="full">
            Programa / nivel *
            <select
              value={form.program_id}
              onChange={(e) => setForm((f) => ({ ...f, program_id: e.target.value }))}
              required
            >
              <option value="">Seleccionar…</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Nombre del plan *
            <input
              placeholder="Ej.: Malla Ingeniería de Sistemas 2026"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label className="full">
            Descripción
            <input
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <label>
            Créditos totales
            <input
              type="number"
              min="0"
              value={form.total_credits}
              onChange={(e) => setForm((f) => ({ ...f, total_credits: e.target.value }))}
            />
          </label>
          {modal?.mode === 'edit' && (
            <label>
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear plan'}
          </button>
        </form>
      </Modal>

      {/* Curso del plan: solo alta (la edición no la expone el backend) */}
      <Modal
        open={courseModal !== null}
        title="Agregar curso al plan"
        description={
          courseModal
            ? `Las materias son las del programa de ${courseModal.plan.name}.`
            : undefined
        }
        onClose={() => setCourseModal(null)}
      >
        <form onSubmit={handleCourseSubmit} className="form-grid">
          <label className="full">
            Materia *
            <select
              value={courseForm.subject_id}
              onChange={(e) => setCourseForm((f) => ({ ...f, subject_id: e.target.value }))}
              required
              disabled={disponibles.length === 0}
            >
              <option value="">Seleccionar…</option>
              {disponibles.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.credits} cr)</option>
              ))}
            </select>
          </label>
          <label>
            Créditos (opcional)
            <input
              type="number"
              min="0"
              placeholder="Usa los de la materia"
              value={courseForm.credits}
              onChange={(e) => setCourseForm((f) => ({ ...f, credits: e.target.value }))}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={courseForm.is_required}
              onChange={(e) => setCourseForm((f) => ({ ...f, is_required: e.target.checked }))}
            />
            Obligatorio
          </label>
          {disponibles.length === 0 && (
            <p className="muted full">Todas las materias del programa ya están en este plan.</p>
          )}
          {courseError && <p className="error full">{courseError}</p>}
          <button className="btn btn-primary full" disabled={courseBusy || disponibles.length === 0}>
            {courseBusy ? 'Agregando…' : 'Agregar curso al plan'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar plan de estudios"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar el plan <strong>{pendingDelete.name}</strong>? Se perderán
              sus {pendingDelete.courses.length} cursos asociados.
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

      <ConfirmDialog
        open={pendingCourse !== null}
        title="Quitar curso del plan"
        confirmLabel="Quitar"
        message={
          pendingCourse ? (
            <>
              ¿Quitar la materia <strong>{pendingCourse.course.subject_name}</strong> del plan{' '}
              <strong>{pendingCourse.plan.name}</strong>?
            </>
          ) : null
        }
        busy={courseDeleteBusy}
        error={courseDeleteError}
        onCancel={() => {
          setPendingCourse(null)
          setCourseDeleteError('')
        }}
        onConfirm={confirmCourseDelete}
      />
    </div>
  )
}

/* ── Salones ─────────────────────────────────────────────────────── */
interface SalonFormState {
  period_id: string
  grade_id: string
  section_id: string
  classroom_id: string
  shift: string
  capacity: string
  is_active: boolean
}

const SALON_EMPTY: SalonFormState = {
  period_id: '',
  grade_id: '',
  section_id: '',
  classroom_id: '',
  shift: '',
  capacity: '30',
  is_active: true,
}

/**
 * Modal de salón con su propia cascada programa → grado → sección.
 * Se monta solo mientras está abierto para recibir los valores iniciales.
 */
function SalonModal({
  esUniversidad,
  periods,
  programs,
  classrooms,
  id,
  programId,
  initial,
  onClose,
  onSaved,
}: {
  esUniversidad: boolean
  periods: Period[]
  programs: Program[]
  classrooms: Classroom[]
  id: number | null
  programId: string
  initial: SalonFormState
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [program, setProgram] = useState(programId)
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [form, setForm] = useState<SalonFormState>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!program) {
      setGrades([])
      setForm((f) => ({ ...f, grade_id: '', section_id: '' }))
      return
    }
    api.get<Grade[]>('/academic/grades', { params: { program_id: program } }).then((res) => {
      setGrades(res.data)
      setForm((f) => {
        const sigue = res.data.some((g) => String(g.id) === f.grade_id)
        const gradeId = sigue ? f.grade_id : res.data[0] ? String(res.data[0].id) : ''
        return { ...f, grade_id: gradeId, section_id: sigue ? f.section_id : '' }
      })
    })
  }, [program])

  useEffect(() => {
    if (!form.grade_id) {
      setSections([])
      setForm((f) => ({ ...f, section_id: '' }))
      return
    }
    api.get<Section[]>('/academic/sections', { params: { grade_id: form.grade_id } }).then((res) => {
      setSections(res.data)
      setForm((f) => {
        const sigue = res.data.some((s) => String(s.id) === f.section_id)
        return { ...f, section_id: sigue ? f.section_id : res.data[0] ? String(res.data[0].id) : '' }
      })
    })
  }, [form.grade_id])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const payload = {
      period_id: Number(form.period_id),
      grade_id: Number(form.grade_id),
      section_id: form.section_id ? Number(form.section_id) : null,
      classroom_id: form.classroom_id ? Number(form.classroom_id) : null,
      shift: form.shift || null,
      capacity: Number(form.capacity),
      is_active: form.is_active,
    }
    try {
      if (id) {
        await api.put(`/academic/salons/${id}`, payload)
        onSaved('Salón actualizado correctamente.')
      } else {
        await api.post('/academic/salons', payload)
        onSaved('Salón creado correctamente.')
      }
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar el salón'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title={id ? 'Editar salón' : 'Nuevo salón'}
      description="El salón se ubica en un período, grado y sección, y puede asignarle un aula."
      onClose={onClose}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="form-grid">
        <label>
          Período *
          <select
            value={form.period_id}
            onChange={(e) => setForm((f) => ({ ...f, period_id: e.target.value }))}
            required
          >
            <option value="">Seleccionar…</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label>
          {esUniversidad ? 'Carrera / nivel' : 'Nivel'} *
          <select value={program} onChange={(e) => setProgram(e.target.value)} required>
            <option value="">Seleccionar…</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label>
          {esUniversidad ? 'Semestre / ciclo' : 'Grado'} *
          <select
            value={form.grade_id}
            onChange={(e) => setForm((f) => ({ ...f, grade_id: e.target.value, section_id: '' }))}
            required
          >
            <option value="">Seleccionar…</option>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        <label>
          Sección
          <select
            value={form.section_id}
            onChange={(e) => setForm((f) => ({ ...f, section_id: e.target.value }))}
          >
            <option value="">— Sin sección —</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        <label>
          Turno
          <select value={form.shift} onChange={(e) => setForm((f) => ({ ...f, shift: e.target.value }))}>
            <option value="">— Sin turno —</option>
            <option value="manana">Mañana</option>
            <option value="tarde">Tarde</option>
            <option value="noche">Noche</option>
          </select>
        </label>
        <label>
          Capacidad
          <input
            type="number"
            min="1"
            value={form.capacity}
            onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
          />
        </label>
        <label className="full">
          Aula (opcional)
          <select
            value={form.classroom_id}
            onChange={(e) => setForm((f) => ({ ...f, classroom_id: e.target.value }))}
          >
            <option value="">— Sin aula —</option>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>{c.name} (cupo {c.capacity})</option>
            ))}
          </select>
        </label>
        {id !== null && (
          <label className="full">
            Estado
            <select
              value={form.is_active ? '1' : '0'}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
            >
              <option value="1">Activo</option>
              <option value="0">Inactivo</option>
            </select>
          </label>
        )}
        {error && <p className="error full">{error}</p>}
        <button className="btn btn-primary full" disabled={busy}>
          {busy ? 'Guardando…' : id ? 'Guardar cambios' : 'Crear salón'}
        </button>
      </form>
    </Modal>
  )
}

function SalonesTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [periods, setPeriods] = useState<Period[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [grades, setGrades] = useState<Grade[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [classrooms, setClassrooms] = useState<Classroom[]>([])
  const [items, setItems] = useState<Salon[]>([])
  const [filtro, setFiltro] = useState({ period_id: '', program_id: '', grade_id: '', section_id: '' })
  const [salonModal, setSalonModal] = useState<{
    id: number | null
    programId: string
    form: SalonFormState
  } | null>(null)
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Salon | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  useEffect(() => {
    api.get<Period[]>('/academic-periods').then((res) => {
      setPeriods(res.data)
      const active = res.data.find((p) => p.is_active) ?? res.data[0]
      if (active) setFiltro((f) => ({ ...f, period_id: String(active.id) }))
    })
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      setFiltro((f) => {
        const sigue = res.data.some((p) => String(p.id) === f.program_id)
        return { ...f, program_id: sigue ? f.program_id : res.data[0] ? String(res.data[0].id) : '' }
      })
    })
    api.get<Classroom[]>('/academic/classrooms').then((res) => setClassrooms(res.data))
  }, [])

  useEffect(() => {
    if (!filtro.program_id) {
      setGrades([])
      setFiltro((f) => ({ ...f, grade_id: '', section_id: '' }))
      return
    }
    api.get<Grade[]>('/academic/grades', { params: { program_id: filtro.program_id } }).then((res) => {
      setGrades(res.data)
      setFiltro((f) => {
        const sigue = res.data.some((g) => String(g.id) === f.grade_id)
        return { ...f, grade_id: sigue ? f.grade_id : res.data[0] ? String(res.data[0].id) : '', section_id: '' }
      })
    })
  }, [filtro.program_id])

  useEffect(() => {
    if (!filtro.grade_id) {
      setSections([])
      setFiltro((f) => ({ ...f, section_id: '' }))
      return
    }
    api.get<Section[]>('/academic/sections', { params: { grade_id: filtro.grade_id } }).then((res) => {
      setSections(res.data)
      setFiltro((f) => {
        const sigue = res.data.some((s) => String(s.id) === f.section_id)
        return { ...f, section_id: sigue ? f.section_id : res.data[0] ? String(res.data[0].id) : '' }
      })
    })
  }, [filtro.grade_id])

  useEffect(() => {
    const params: Record<string, string> = {}
    if (filtro.period_id) params.period_id = filtro.period_id
    if (filtro.grade_id) params.grade_id = filtro.grade_id
    if (filtro.section_id) params.section_id = filtro.section_id
    api.get<Salon[]>('/academic/salons', { params }).then((res) => setItems(res.data))
  }, [filtro.period_id, filtro.grade_id, filtro.section_id])

  function loadSalons() {
    const params: Record<string, string> = {}
    if (filtro.period_id) params.period_id = filtro.period_id
    if (filtro.grade_id) params.grade_id = filtro.grade_id
    if (filtro.section_id) params.section_id = filtro.section_id
    api.get<Salon[]>('/academic/salons', { params }).then((res) => setItems(res.data))
  }

  function openCreate() {
    setSalonModal({
      id: null,
      programId: filtro.program_id,
      form: {
        ...SALON_EMPTY,
        period_id: filtro.period_id,
        grade_id: filtro.grade_id,
        section_id: filtro.section_id,
      },
    })
  }

  function openEdit(row: Salon) {
    setSalonModal({
      id: row.id,
      programId: String(row.program_id ?? filtro.program_id),
      form: {
        period_id: String(row.period_id),
        grade_id: String(row.grade_id),
        section_id: row.section_id ? String(row.section_id) : '',
        classroom_id: row.classroom_id ? String(row.classroom_id) : '',
        shift: row.shift ?? '',
        capacity: String(row.capacity),
        is_active: row.is_active,
      },
    })
  }

  function handleSaved(message: string) {
    setSalonModal(null)
    setNotice(message)
    loadSalons()
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/salons/${pendingDelete.id}`)
      setNotice(`Salón de ${pendingDelete.grade_name} eliminado.`)
      setPendingDelete(null)
      loadSalons()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga matriculas asociadas.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Período
          <select
            value={filtro.period_id}
            onChange={(e) => setFiltro((f) => ({ ...f, period_id: e.target.value }))}
          >
            {periods.length === 0 && <option value="">— Sin períodos —</option>}
            {periods.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          {esUniversidad ? 'Carrera' : 'Nivel'}
          <select
            value={filtro.program_id}
            onChange={(e) => setFiltro((f) => ({ ...f, program_id: e.target.value, grade_id: '', section_id: '' }))}
          >
            {programs.length === 0 && <option value="">— Sin programas —</option>}
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          {esUniversidad ? 'Semestre/Ciclo' : 'Grado'}
          <select
            value={filtro.grade_id}
            onChange={(e) => setFiltro((f) => ({ ...f, grade_id: e.target.value, section_id: '' }))}
          >
            {grades.length === 0 && <option value="">— Sin grados —</option>}
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
        {sections.length > 0 && (
          <label className="select-filter">
            Sección
            <select
              value={filtro.section_id}
              onChange={(e) => setFiltro((f) => ({ ...f, section_id: e.target.value }))}
            >
              <option value="">— Sin sección —</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Salones</h2>
        {isAdmin && (
          <button
            className="btn btn-primary"
            onClick={openCreate}
            disabled={!filtro.period_id || !filtro.grade_id}
          >
            <Icon name="plus" size={16} /> Crear salón
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">No hay salones para la selección actual.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Período</th>
                <th>{esUniversidad ? 'Semestre' : 'Grado'}</th>
                <th>Sección</th>
                <th>Turno</th>
                <th>Aula</th>
                <th>
                  {items.some((s) => s.capacity > 0) ? 'Ocupación' : 'Capacidad'}
                </th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s.id}>
                  <td>{s.period_name}</td>
                  <td>{s.grade_name}</td>
                  <td>{s.section_name ?? '—'}</td>
                  <td>{shiftLabel(s.shift)}</td>
                  <td>{s.classroom_name ?? '—'}</td>
                  <td>
                    {s.occupancy > 0 ? (
                      <span>
                        <strong>{s.occupancy}</strong>/{s.capacity}
                        {s.occupancy >= s.capacity && <span className="badge badge-warn"> Lleno</span>}
                      </span>
                    ) : (
                      `0/${s.capacity}`
                    )}
                  </td>
                  {isAdmin && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(s)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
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
        </div>
      )}

      {salonModal && (
        <SalonModal
          key={salonModal.id ?? 'nuevo'}
          esUniversidad={esUniversidad}
          periods={periods}
          programs={programs}
          classrooms={classrooms}
          id={salonModal.id}
          programId={salonModal.programId}
          initial={salonModal.form}
          onClose={() => setSalonModal(null)}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar salón"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar el salón de <strong>{pendingDelete.grade_name}</strong> (
              {pendingDelete.period_name})? No se eliminará si tiene matriculas asociadas.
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

/* ── Aulas ───────────────────────────────────────────────────────── */
function AulasTab({ isAdmin }: { isAdmin: boolean }) {
  const [items, setItems] = useState<Classroom[]>([])
  const EMPTY = { name: '', capacity: '30', notes: '', is_active: true }
  const [form, setForm] = useState(EMPTY)
  const [modal, setModal] = useState<CrudModal<Classroom>>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Classroom | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load() {
    api.get<Classroom[]>('/academic/classrooms').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  function openCreate() {
    setForm(EMPTY)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Classroom) {
    setForm({ name: row.name, capacity: String(row.capacity), notes: row.notes ?? '', is_active: row.is_active })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      name: form.name,
      capacity: Number(form.capacity),
      notes: form.notes || null,
      is_active: form.is_active,
    }
    try {
      if (modal?.mode === 'edit') {
        await api.put(`/academic/classrooms/${modal.row.id}`, payload)
        setNotice(`Aula ${payload.name} actualizada.`)
      } else {
        await api.post('/academic/classrooms', payload)
        setNotice(`Aula ${payload.name} creada.`)
      }
      setModal(null)
      load()
    } catch (err: unknown) {
      setError(detailOf(err, 'Error al guardar el aula'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/academic/classrooms/${pendingDelete.id}`)
      setNotice(`Aula ${pendingDelete.name} eliminada.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      setDeleteError(
        detailOf(err, 'No se pudo eliminar. Verifica que no tenga salones asignados.'),
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="panel">
      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Aulas registradas</h2>
        {isAdmin && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear aula
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay aulas registradas.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Aula</th>
                <th>Capacidad</th>
                <th>Notas</th>
                {isAdmin && <th></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>{a.name}</td>
                  <td>{a.capacity}</td>
                  <td>{a.notes ?? '—'}</td>
                  {isAdmin && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(a)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
                        </button>
                        <button
                          className="btn-icon danger"
                          onClick={() => setPendingDelete(a)}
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
        </div>
      )}

      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nueva aula' : 'Editar aula'}
        description="Las aulas se asignan a los salones desde la pestaña Salones."
        onClose={() => setModal(null)}
      >
        <form onSubmit={handleSubmit} className="form-grid">
          <label>
            Nombre *
            <input
              placeholder="Ej.: Aula 101"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
          </label>
          <label>
            Capacidad
            <input
              type="number"
              min="1"
              value={form.capacity}
              onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))}
            />
          </label>
          <label className="full">
            Notas
            <input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </label>
          {modal?.mode === 'edit' && (
            <label className="full">
              Estado
              <select
                value={form.is_active ? '1' : '0'}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : modal?.mode === 'edit' ? 'Guardar cambios' : 'Crear aula'}
          </button>
        </form>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar aula"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar el aula <strong>{pendingDelete.name}</strong>? No se
              eliminará si tiene salones asignados.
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
