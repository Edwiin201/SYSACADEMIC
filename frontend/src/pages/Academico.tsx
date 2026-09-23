import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'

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

type Tab = 'programas' | 'grados' | 'secciones' | 'materias'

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
  const isAdmin = user?.role === 'admin'
  const [tab, setTab] = useState<Tab>('programas')

  const esUniversidad = institution?.type === 'universidad'

  const tabLabels: Record<Tab, string> = {
    programas: esUniversidad ? 'Carreras' : 'Niveles',
    grados: esUniversidad ? 'Semestres / Ciclos' : 'Grados',
    secciones: 'Secciones',
    materias: 'Materias',
  }

  return (
    <div>
      <h1>📚 Estructura Académica</h1>
      <p className="muted">
        {esUniversidad
          ? 'Organiza las carreras, sus ciclos y las materias con créditos.'
          : 'Organiza los niveles, grados, secciones y las materias del colegio.'}
      </p>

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
    </div>
  )
}

/* ── Programas (carreras o niveles) ─────────────────────────────── */
function ProgramasTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [items, setItems] = useState<Program[]>([])
  const [form, setForm] = useState({ name: '', kind: esUniversidad ? 'carrera' : 'nivel', code: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function load() {
    api.get<Program[]>('/academic/programs').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/programs', { ...form, code: form.code || null })
      setForm({ name: '', kind: esUniversidad ? 'carrera' : 'nivel', code: '' })
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este programa académico?')) return
    await api.delete(`/academic/programs/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo {(esUniversidad ? 'programa' : 'nivel')}</h2>
          <label>
            Nombre *
            <input
              placeholder={esUniversidad ? 'Ej.: Ingeniería de Sistemas' : 'Ej.: Educación Primaria'}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Código
            <input
              placeholder="Ej.: IS-01"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear'}
          </button>
        </form>
      )}

      <h3>Registrados</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay programas académicos.</p>
      ) : (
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
                    <button className="btn btn-ghost small-btn" onClick={() => remove(p.id)}>Eliminar</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/* ── Grados (semestres/ciclos o grados escolares) ───────────────── */
function GradosTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [items, setItems] = useState<Grade[]>([])
  const [programId, setProgramId] = useState('')
  const [form, setForm] = useState({ name: '', order_index: '1' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api
      .get<Grade[]>('/academic/grades', { params: { program_id: programId } })
      .then((res) => setItems(res.data))
  }, [programId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/grades', {
        program_id: Number(programId),
        name: form.name,
        order_index: Number(form.order_index),
      })
      setForm({ name: '', order_index: '1' })
      if (programId) {
        const res = await api.get<Grade[]>('/academic/grades', { params: { program_id: programId } })
        setItems(res.data)
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este grado?')) return
    await api.delete(`/academic/grades/${id}`)
    if (programId) {
      const res = await api.get<Grade[]>('/academic/grades', { params: { program_id: programId } })
      setItems(res.data)
    }
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {esUniversidad ? 'Carrera' : 'Nivel'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo grado</h2>
          <label>
            Nombre *
            <input
              placeholder={esUniversidad ? 'Ej.: Semestre I' : 'Ej.: 1° Grado'}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Orden
            <input
              type="number"
              min="1"
              value={form.order_index}
              onChange={(e) => setForm({ ...form, order_index: e.target.value })}
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear grado'}
          </button>
        </form>
      )}

      <h3>Grados de {programs.find((p) => String(p.id) === programId)?.name ?? '…'}</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay grados para este programa.</p>
      ) : (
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
                    <button className="btn btn-ghost small-btn" onClick={() => remove(g.id)}>Eliminar</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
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
  const [form, setForm] = useState({ name: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api.get<Grade[]>('/academic/grades', { params: { program_id: programId } }).then((res) => {
      setGrades(res.data)
      if (res.data.length > 0) setGradeId(String(res.data[0].id))
    })
  }, [programId])

  useEffect(() => {
    if (!gradeId) return
    api.get<Section[]>('/academic/sections', { params: { grade_id: gradeId } }).then((res) => setItems(res.data))
  }, [gradeId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/sections', { grade_id: Number(gradeId), name: form.name })
      setForm({ name: '' })
      const res = await api.get<Section[]>('/academic/sections', { params: { grade_id: gradeId } })
      setItems(res.data)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta sección?')) return
    await api.delete(`/academic/sections/${id}`)
    const res = await api.get<Section[]>('/academic/sections', { params: { grade_id: gradeId } })
    setItems(res.data)
  }

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Nivel
          <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className="select-filter">
          Grado
          <select value={gradeId} onChange={(e) => setGradeId(e.target.value)}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </label>
      </div>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva sección</h2>
          <label>
            Nombre (letra o paralelo) *
            <input
              placeholder="Ej.: A, B, C, Única"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear sección'}
          </button>
        </form>
      )}

      <h3>Secciones</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay secciones para este grado.</p>
      ) : (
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
                    <button className="btn btn-ghost small-btn" onClick={() => remove(s.id)}>Eliminar</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/* ── Materias ───────────────────────────────────────────────────── */
function MateriasTab({ isAdmin, esUniversidad }: { isAdmin: boolean; esUniversidad: boolean }) {
  const [programs, setPrograms] = useState<Program[]>([])
  const [items, setItems] = useState<Subject[]>([])
  const [programId, setProgramId] = useState('')
  const [form, setForm] = useState({ name: '', code: '', credits: '0', weekly_hours: '0' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api.get<Program[]>('/academic/programs').then((res) => {
      setPrograms(res.data)
      if (res.data.length > 0 && !programId) setProgramId(String(res.data[0].id))
    })
  }, [])

  useEffect(() => {
    if (!programId) return
    api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } }).then((res) => setItems(res.data))
  }, [programId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic/subjects', {
        name: form.name,
        code: form.code || null,
        program_id: Number(programId),
        credits: Number(form.credits),
        weekly_hours: Number(form.weekly_hours),
      })
      setForm({ name: '', code: '', credits: '0', weekly_hours: '0' })
      const res = await api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } })
      setItems(res.data)
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al crear')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta materia?')) return
    await api.delete(`/academic/subjects/${id}`)
    const res = await api.get<Subject[]>('/academic/subjects', { params: { program_id: programId } })
    setItems(res.data)
  }

  return (
    <div className="panel">
      <label className="select-filter">
        {esUniversidad ? 'Carrera' : 'Nivel'}
        <select value={programId} onChange={(e) => setProgramId(e.target.value)}>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

      {isAdmin && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva materia</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Matemática II"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
          </label>
          <label>
            Código
            <input
              placeholder="Ej.: MAT-102"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </label>
          {esUniversidad ? (
            <>
              <label>
                Créditos
                <input
                  type="number"
                  min="0"
                  value={form.credits}
                  onChange={(e) => setForm({ ...form, credits: e.target.value })}
                />
              </label>
              <label>
                Horas semanales
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={form.weekly_hours}
                  onChange={(e) => setForm({ ...form, weekly_hours: e.target.value })}
                />
              </label>
            </>
          ) : (
            <label>
              Horas semanales
              <input
                type="number"
                min="0"
                step="0.5"
                value={form.weekly_hours}
                onChange={(e) => setForm({ ...form, weekly_hours: e.target.value })}
              />
            </label>
          )}
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear materia'}
          </button>
        </form>
      )}

      <h3>Materias de {programs.find((p) => String(p.id) === programId)?.name ?? '…'}</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay materias para este programa.</p>
      ) : (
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
                    <button className="btn btn-ghost small-btn" onClick={() => remove(s.id)}>Eliminar</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}