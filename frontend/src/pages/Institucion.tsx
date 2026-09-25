import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import { getRoleCode, hasAnyPermission } from '../lib/access'

interface Institution {
  id: number
  name: string
  type: string
  acronym: string | null
  ruc: string | null
  address: string | null
  phone: string | null
  email: string | null
  is_active: boolean
}

interface AcademicPeriod {
  id: number
  institution_id: number
  name: string
  period_type: string
  start_date: string
  end_date: string
  is_active: boolean
}

interface GradingScale {
  id: number
  institution_id: number
  name: string
  max_value: number
  min_pass_value: number
}

type Tab = 'institucion' | 'instituciones' | 'periodos' | 'escalas' | 'config' | 'auditoria'

const PERIOD_TYPES = [
  { value: 'semestre', label: 'Semestre' },
  { value: 'cuatrimestre', label: 'Cuatrimestre' },
  { value: 'trimestre', label: 'Trimestre' },
  { value: 'bimestre', label: 'Bimestre' },
  { value: 'anio', label: 'Año escolar' },
]

const MONEDAS = ['PEN', 'USD', 'EUR', 'COP', 'MXN']

const TIPO_LABEL: Record<string, string> = {
  universidad: 'Universidad',
  colegio: 'Colegio',
}

export default function Institucion() {
  const { user } = useAuth()
  const isAdmin = hasAnyPermission(user, ['instituciones:editar', 'instituciones:supervisar', 'periodos:gestionar'])
  const isSuper = getRoleCode(user) === 'SUPERADMIN'
  const [tab, setTab] = useState<Tab>('institucion')

  return (
    <div className="module-page">
      <PageHeader
        icon="building"
        eyebrow="Administración institucional"
        title="Configuración de la institución"
        description="Define la identidad, los períodos académicos, las escalas de notas y las reglas generales."
      />

      <div className="tabs">
        <button className={tab === 'institucion' ? 'active' : ''} onClick={() => setTab('institucion')}>
          Institución
        </button>
        {isSuper && (
          <button className={tab === 'instituciones' ? 'active' : ''} onClick={() => setTab('instituciones')}>
            Instituciones
          </button>
        )}
        <button className={tab === 'periodos' ? 'active' : ''} onClick={() => setTab('periodos')}>
          Períodos
        </button>
        <button className={tab === 'escalas' ? 'active' : ''} onClick={() => setTab('escalas')}>
          Escalas de notas
        </button>
        <button className={tab === 'config' ? 'active' : ''} onClick={() => setTab('config')}>
          Configuración
        </button>
        <button className={tab === 'auditoria' ? 'active' : ''} onClick={() => setTab('auditoria')}>
          Auditoría
        </button>
      </div>

      {tab === 'institucion' && <InstitucionTab isAdmin={isAdmin} />}
      {tab === 'instituciones' && isSuper && <InstitucionesTab />}
      {tab === 'periodos' && <PeriodosTab isAdmin={isAdmin} />}
      {tab === 'escalas' && <EscalasTab isAdmin={isAdmin} />}
      {tab === 'config' && <ConfigTab isAdmin={isAdmin} />}
      {tab === 'auditoria' && <AuditoriaTab isAdmin={isAdmin} />}
    </div>
  )
}

/* ── Pestaña 1: Institución ─────────────────────────────────────── */
function InstitucionTab({ isAdmin }: { isAdmin: boolean }) {
  const [institution, setInstitution] = useState<Institution | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [form, setForm] = useState({
    name: '',
    type: 'universidad',
    acronym: '',
    ruc: '',
    address: '',
    phone: '',
    email: '',
  })
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .get<Institution>('/institutions/current')
      .then((res) => {
        setInstitution(res.data)
        setForm({
          name: res.data.name,
          type: res.data.type,
          acronym: res.data.acronym ?? '',
          ruc: res.data.ruc ?? '',
          address: res.data.address ?? '',
          phone: res.data.phone ?? '',
          email: res.data.email ?? '',
        })
      })
      .catch(() => setNotFound(true))
  }, [])

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (institution) {
        const res = await api.put<Institution>(
          `/institutions/${institution.id}`,
          form,
        )
        setInstitution(res.data)
      } else {
        const res = await api.post<Institution>('/institutions', form)
        setInstitution(res.data)
        setNotFound(false)
      }
      setEditing(false)
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al guardar la institución')
      } else {
        setError('Error al guardar la institución')
      }
    } finally {
      setBusy(false)
    }
  }

  if (!institution && !notFound) return <p className="muted">Cargando…</p>

  const tipo = institution?.type ?? form.type

  return (
    <div className="card panel">
      {institution && !editing ? (
        <div>
          <div className="row space-between">
            <h2>{institution.name}</h2>
            {isAdmin && (
              <button className="btn btn-primary" onClick={() => setEditing(true)}>
                Editar
              </button>
            )}
          </div>
          <p><span className="badge">{TIPO_LABEL[institution.type] ?? institution.type}</span></p>
          <dl className="details">
            <dt>Siglas</dt><dd>{institution.acronym || '—'}</dd>
            <dt>RUC</dt><dd>{institution.ruc || '—'}</dd>
            <dt>Dirección</dt><dd>{institution.address || '—'}</dd>
            <dt>Teléfono</dt><dd>{institution.phone || '—'}</dd>
            <dt>Correo</dt><dd>{institution.email || '—'}</dd>
          </dl>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="form-grid">
          <h2>{institution ? 'Editar institución' : 'Registrar institución'}</h2>

          <label>
            Nombre de la institución *
            <input
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>

          <label>
            Tipo de institución *
            <select value={form.type} onChange={(e) => update('type', e.target.value)}>
              <option value="universidad">Universidad</option>
              <option value="colegio">Colegio</option>
            </select>
          </label>

          <label>
            Siglas
            <input
              value={form.acronym}
              onChange={(e) => update('acronym', e.target.value)}
              maxLength={20}
            />
          </label>

          <label>
            RUC
            <input
              value={form.ruc}
              onChange={(e) => update('ruc', e.target.value)}
              maxLength={20}
            />
          </label>

          <label className="full">
            Dirección
            <input
              value={form.address}
              onChange={(e) => update('address', e.target.value)}
            />
          </label>

          <label>
            Teléfono
            <input
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
            />
          </label>

          <label>
            Correo electrónico
            <input
              type="email"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
            />
          </label>

          {error && <p className="error full">{error}</p>}

          <div className="row full">
            <button className="btn btn-primary" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
            {institution && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditing(false)}
              >
                Cancelar
              </button>
            )}
          </div>

          <p className="hint full">
            {tipo === 'universidad'
              ? '💡 Adaptación: carreras, facultades, semestres y créditos.'
              : '💡 Adaptación: niveles, grados, secciones y boletines.'}
          </p>
        </form>
      )}
    </div>
  )
}

/* ── Pestaña 2: Períodos académicos ─────────────────────────────── */
function PeriodosTab({ isAdmin }: { isAdmin: boolean }) {
  const [periods, setPeriods] = useState<AcademicPeriod[]>([])
  const [form, setForm] = useState({
    name: '',
    period_type: 'semestre',
    start_date: '',
    end_date: '',
    is_active: false,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function load() {
    api.get<AcademicPeriod[]>('/academic-periods').then((res) => setPeriods(res.data))
  }

  useEffect(load, [])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/academic-periods', form)
      setForm({ name: '', period_type: 'semestre', start_date: '', end_date: '', is_active: false })
      load()
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al crear el período')
      } else {
        setError('Error al crear el período')
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este período académico?')) return
    await api.delete(`/academic-periods/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin ? (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo período académico</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: 2026-I, Año Escolar 2026"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
          <label>
            Tipo de período *
            <select value={form.period_type} onChange={(e) => update('period_type', e.target.value)}>
              {PERIOD_TYPES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>
          <label>
            Inicio *
            <input
              type="date"
              value={form.start_date}
              onChange={(e) => update('start_date', e.target.value)}
              required
            />
          </label>
          <label>
            Fin *
            <input
              type="date"
              value={form.end_date}
              onChange={(e) => update('end_date', e.target.value)}
              required
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => update('is_active', e.target.checked)}
            />
            Período activo
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear período'}
          </button>
        </form>
      ) : (
        <p className="muted">Solo administradores pueden gestionar períodos.</p>
      )}

      <h3>Períodos registrados</h3>
      {periods.length === 0 ? (
        <p className="muted">Aún no hay períodos académicos.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>Inicio</th>
              <th>Fin</th>
              <th>Estado</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{PERIOD_TYPES.find((x) => x.value === p.period_type)?.label ?? p.period_type}</td>
                <td>{p.start_date}</td>
                <td>{p.end_date}</td>
                <td>{p.is_active ? <span className="badge">Activo</span> : '—'}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(p.id)}>
                      Eliminar
                    </button>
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

/* ── Pestaña 3: Escalas de notas ────────────────────────────────── */
function EscalasTab({ isAdmin }: { isAdmin: boolean }) {
  const [scales, setScales] = useState<GradingScale[]>([])
  const [form, setForm] = useState({ name: '', max_value: '', min_pass_value: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function load() {
    api.get<GradingScale[]>('/grading-scales').then((res) => setScales(res.data))
  }

  useEffect(load, [])

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/grading-scales', {
        name: form.name,
        max_value: Number(form.max_value),
        min_pass_value: Number(form.min_pass_value),
      })
      setForm({ name: '', max_value: '', min_pass_value: '' })
      load()
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al crear la escala')
      } else {
        setError('Error al crear la escala')
      }
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar esta escala de notas?')) return
    await api.delete(`/grading-scales/${id}`)
    load()
  }

  return (
    <div className="panel">
      {isAdmin ? (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nueva escala de notas</h2>
          <label>
            Nombre *
            <input
              placeholder="Ej.: Escala 0-20, Escala 0-100"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
          <label>
            Valor máximo *
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Ej.: 20"
              value={form.max_value}
              onChange={(e) => update('max_value', e.target.value)}
              required
            />
          </label>
          <label>
            Nota mínima aprobatoria *
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Ej.: 10"
              value={form.min_pass_value}
              onChange={(e) => update('min_pass_value', e.target.value)}
              required
            />
          </label>
          {error && <p className="error full">{error}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Creando…' : 'Crear escala'}
          </button>
        </form>
      ) : (
        <p className="muted">Solo administradores pueden gestionar escalas.</p>
      )}

      <h3>Escalas registradas</h3>
      {scales.length === 0 ? (
        <p className="muted">Aún no hay escalas de notas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Escala</th>
              <th>Mínimo aprobatorio</th>
              {isAdmin && <th></th>}
            </tr>
          </thead>
          <tbody>
            {scales.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>0 — {s.max_value}</td>
                <td>{s.min_pass_value}</td>
                {isAdmin && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(s.id)}>
                      Eliminar
                    </button>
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

/* ── Configuración institucional (Fase H) ──────────────────────── */
interface InstitutionConfig {
  id: number
  institution_id: number
  nota_min: number
  nota_max: number
  nota_aprobatoria: number
  tipo_periodo: string
  moneda: string
}

function ConfigTab({ isAdmin }: { isAdmin: boolean }) {
  const [config, setConfig] = useState<InstitutionConfig | null>(null)
  const [form, setForm] = useState({
    nota_min: '0',
    nota_max: '20',
    nota_aprobatoria: '10.5',
    tipo_periodo: 'semestre',
    moneda: 'PEN',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    api
      .get<InstitutionConfig>('/institutions/config')
      .then((res) => {
        setConfig(res.data)
        setForm({
          nota_min: String(res.data.nota_min),
          nota_max: String(res.data.nota_max),
          nota_aprobatoria: String(res.data.nota_aprobatoria),
          tipo_periodo: res.data.tipo_periodo,
          moneda: res.data.moneda,
        })
      })
      .catch(() => setError('Configuración no disponible: crea la institución y la escala de notas.'))
  }, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      await api.put('/institutions/config', {
        nota_min: Number(form.nota_min),
        nota_max: Number(form.nota_max),
        nota_aprobatoria: Number(form.nota_aprobatoria),
        tipo_periodo: form.tipo_periodo,
        moneda: form.moneda,
      })
      setMessage('Configuración guardada. Se usa para el egreso y el sistema.')
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al guardar la configuración')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <p className="muted">
        Absorbe los valores de la escala de notas activa (nota_min / nota_max)
        y define la nota aprobatoria, el tipo de período y la moneda. La nota
        aprobatoria se usa para calcular los créditos aprobados en el egreso.
      </p>
      {!config && error && <p className="error">{error}</p>}
      {config && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Parámetros institucionales</h2>
          <label>
            Nota mínima
            <input type="number" step="0.01" min="0" value={form.nota_min} onChange={(e) => setForm({ ...form, nota_min: e.target.value })} required />
          </label>
          <label>
            Nota máxima
            <input type="number" step="0.01" min="0" value={form.nota_max} onChange={(e) => setForm({ ...form, nota_max: e.target.value })} required />
          </label>
          <label>
            Nota aprobatoria
            <input type="number" step="0.01" min="0" value={form.nota_aprobatoria} onChange={(e) => setForm({ ...form, nota_aprobatoria: e.target.value })} required />
          </label>
          <label>
            Tipo de período
            <select value={form.tipo_periodo} onChange={(e) => setForm({ ...form, tipo_periodo: e.target.value })}>
              {PERIOD_TYPES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </label>
          <label>
            Moneda
            <select value={form.moneda} onChange={(e) => setForm({ ...form, moneda: e.target.value })}>
              {MONEDAS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </label>
          {error && <p className="error full">{error}</p>}
          {message && <p className="ok full">{message}</p>}
          {isAdmin && (
            <button className="btn btn-primary full" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar configuración'}
            </button>
          )}
        </form>
      )}
    </div>
  )
}

/* ── Auditoría (Fase H) ─────────────────────────────────────────── */
interface AuditEntry {
  id: number
  username: string | null
  tabla: string
  operacion: string
  registro_id: number | null
  detalle: Record<string, unknown> | null
  fecha: string
}

function AuditoriaTab({ isAdmin }: { isAdmin: boolean }) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [filters, setFilters] = useState({ tabla: '', operacion: '' })
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!isAdmin) return
    api
      .get<AuditEntry[]>('/audit', {
        params: {
          tabla: filters.tabla || undefined,
          operacion: filters.operacion || undefined,
        },
      })
      .then((res) => setEntries(res.data))
  }, [isAdmin, filters.tabla, filters.operacion, reload])

  if (!isAdmin) {
    return <p className="muted">Solo los administradores pueden ver la auditoría.</p>
  }

  const summary = (d: Record<string, unknown> | null) => {
    if (!d) return '—'
    try {
      return JSON.stringify(d).slice(0, 120)
    } catch {
      return '—'
    }
  }

  return (
    <div className="panel">
      <div className="row">
        <label className="select-filter">
          Tabla
          <input
            value={filters.tabla}
            placeholder="Ej.: notas, pagos"
            onChange={(e) => setFilters({ ...filters, tabla: e.target.value })}
          />
        </label>
        <label className="select-filter">
          Operación
          <select value={filters.operacion} onChange={(e) => setFilters({ ...filters, operacion: e.target.value })}>
            <option value="">Todas</option>
            <option value="INSERT">INSERT</option>
            <option value="UPDATE">UPDATE</option>
            <option value="DELETE">DELETE</option>
          </select>
        </label>
        <button className="btn btn-ghost small-btn" onClick={() => setReload((r) => r + 1)}>↻ Recargar</button>
      </div>

      {entries.length === 0 ? (
        <p className="muted">Sin eventos de auditoría registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Usuario</th>
              <th>Tabla</th>
              <th>Op.</th>
              <th>Registro</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.fecha).toLocaleString()}</td>
                <td>{e.username ?? '—'}</td>
                <td>{e.tabla}</td>
                <td><span className="badge">{e.operacion}</span></td>
                <td>{e.registro_id ?? '—'}</td>
                <td title={summary(e.detalle)}>{summary(e.detalle)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

/* ── Consola global del superadmin: instituciones ───────────────── */
function InstitucionesTab() {
  const { institution: activa } = useAuth()
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [form, setForm] = useState({
    name: '',
    type: 'universidad',
    acronym: '',
    ruc: '',
    address: '',
    phone: '',
    email: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    api
      .get<Institution[]>('/institutions')
      .then((res) => setInstitutions(res.data))
      .catch(() => setError('No se pudo cargar la lista de instituciones'))
  }, [])

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function crearInstitucion(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const res = await api.post<Institution>('/institutions', form)
      setInstitutions((list) => [...list, res.data])
      setForm({
        name: '',
        type: 'universidad',
        acronym: '',
        ruc: '',
        address: '',
        phone: '',
        email: '',
      })
      setMessage(
        `Institución creada: ${res.data.name}. Usa "Entrar" para operar en ella y crear su administrador.`,
      )
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'response' in err) {
        const e = err as { response?: { data?: { detail?: string } } }
        setError(e.response?.data?.detail ?? 'Error al crear la institución')
      } else {
        setError('Error al crear la institución')
      }
    } finally {
      setBusy(false)
    }
  }

  function entrar(id: number) {
    localStorage.setItem('active_institution_id', String(id))
    window.location.reload()
  }

  return (
    <div className="card panel">
      <div className="row space-between">
        <h2>Instituciones del sistema</h2>
        <span className="badge">{institutions.length} registradas</span>
      </div>
      <p className="muted">
        Vista global del superadministrador. Entra en una institución para
        operar sus módulos; cada institución tiene su propio administrador
        (módulo Usuarios, desde la institución correspondiente).
      </p>

      {institutions.length === 0 ? (
        <p className="muted">Aún no hay instituciones registradas.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Institución</th>
              <th>Tipo</th>
              <th>Acrónimo</th>
              <th>RUC</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {institutions.map((inst) => (
              <tr key={inst.id}>
                <td><strong>{inst.name}</strong></td>
                <td>{TIPO_LABEL[inst.type] ?? inst.type}</td>
                <td>{inst.acronym || '—'}</td>
                <td>{inst.ruc || '—'}</td>
                <td>
                  {activa?.id === inst.id ? (
                    <span className="badge variant-ok">En uso</span>
                  ) : inst.is_active ? (
                    <span className="badge">Habilitada</span>
                  ) : (
                    <span className="badge">Registrada</span>
                  )}
                </td>
                <td>
                  {activa?.id === inst.id ? (
                    <span className="muted">Institución activa</span>
                  ) : (
                    <button className="btn" onClick={() => entrar(inst.id)}>
                      Entrar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>Crear nueva institución</h3>
      <form onSubmit={crearInstitucion} className="form-grid">
        <label>
          Nombre *
          <input
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
            required
          />
        </label>
        <label>
          Tipo *
          <select value={form.type} onChange={(e) => update('type', e.target.value)}>
            <option value="universidad">Universidad</option>
            <option value="colegio">Colegio</option>
          </select>
        </label>
        <label>
          Acrónimo
          <input
            value={form.acronym}
            onChange={(e) => update('acronym', e.target.value)}
            placeholder="Ej.: UPN"
          />
        </label>
        <label>
          RUC
          <input
            value={form.ruc}
            onChange={(e) => update('ruc', e.target.value)}
            placeholder="Ej.: 20123456789"
          />
        </label>
        <label className="full">
          Dirección
          <input value={form.address} onChange={(e) => update('address', e.target.value)} />
        </label>
        <label className="full">
          Teléfono
          <input value={form.phone} onChange={(e) => update('phone', e.target.value)} />
        </label>
        <label className="full">
          Correo
          <input
            type="email"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
          />
        </label>
        {error && <p className="error full">{error}</p>}
        {message && <p className="ok full">{message}</p>}
        <button className="btn btn-primary full" disabled={busy}>
          {busy ? 'Creando…' : 'Crear institución'}
        </button>
      </form>
    </div>
  )
}
