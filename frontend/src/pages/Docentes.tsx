import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import { hasAnyPermission } from '../lib/access'

interface Docente {
  id: number
  code: string
  specialty: string | null
  hire_date: string | null
  is_active: boolean
  first_name: string
  last_name: string
  document_type: string
  document_number: string
  phone: string | null
  email: string | null
  username: string | null
}

const TIPO_DOC = ['dni', 'carnet', 'pasaporte', 'otros']

export default function Docentes() {
  const { user } = useAuth()
  const canEdit = hasAnyPermission(user, ['docentes:gestionar'])
  const [items, setItems] = useState<Docente[]>([])
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    document_type: 'dni',
    document_number: '',
    birth_date: '',
    gender: 'masculino',
    phone: '',
    email: '',
    address: '',
    specialty: '',
    code: '',
    hire_date: '',
    create_account: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function load() {
    api.get<Docente[]>('/people/docentes').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSuccess('')
    try {
      await api.post('/people/docentes', {
        ...form,
        birth_date: form.birth_date || null,
        hire_date: form.hire_date || null,
        email: form.email || null,
        phone: form.phone || null,
        address: form.address || null,
        specialty: form.specialty || null,
        code: form.code || null,
      })
      setSuccess(`Docente ${form.first_name} ${form.last_name} registrado correctamente.`)
      setForm({
        first_name: '', last_name: '', document_type: 'dni', document_number: '',
        birth_date: '', gender: 'masculino', phone: '', email: '', address: '',
        specialty: '', code: '', hire_date: '', create_account: true,
      })
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar el docente')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: number) {
    if (!confirm('¿Eliminar este docente?')) return
    await api.delete(`/people/docentes/${id}`)
    load()
  }

  return (
    <div className="module-page">
      <PageHeader
        icon="teacher"
        eyebrow="Talento institucional"
        title="Docentes"
        description="Administra la información profesional, el contacto y el acceso de cada docente."
      />

      {canEdit && (
        <form onSubmit={handleSubmit} className="form-grid card">
          <h2 className="full">Nuevo docente</h2>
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
          <label>
            Especialidad
            <input value={form.specialty} onChange={(e) => update('specialty', e.target.value)} />
          </label>
          <label>
            Código del docente
            <input placeholder="Ej.: DOC-001 (opcional)" value={form.code} onChange={(e) => update('code', e.target.value)} />
          </label>
          <label>
            Fecha de ingreso
            <input type="date" value={form.hire_date} onChange={(e) => update('hire_date', e.target.value)} />
          </label>
          <label className="check full">
            <input
              type="checkbox"
              checked={form.create_account}
              onChange={(e) => update('create_account', e.target.checked)}
            />
            Crear cuenta de usuario automáticamente (usuario: documento, clave: 123456)
          </label>
          {error && <p className="error full">{error}</p>}
          {success && <p className="ok full">{success}</p>}
          <button className="btn btn-primary full" disabled={busy}>
            {busy ? 'Guardando…' : 'Registrar docente'}
          </button>
        </form>
      )}

      <h3>Docentes registrados</h3>
      {items.length === 0 ? (
        <p className="muted">Aún no hay docentes registrados.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Docente</th>
              <th>Documento</th>
              <th>Especialidad</th>
              <th>Código</th>
              <th>Usuario</th>
              <th>Correo</th>
              {canEdit && <th></th>}
            </tr>
          </thead>
          <tbody>
            {items.map((d) => (
              <tr key={d.id}>
                <td>
                  <strong>{d.last_name}, {d.first_name}</strong>
                  {d.is_active ? null : <span className="badge badge-warn"> Inactivo</span>}
                </td>
                <td>{d.document_type.toUpperCase()}: {d.document_number}</td>
                <td>{d.specialty ?? '—'}</td>
                <td>{d.code}</td>
                <td>{d.username ?? '—'}</td>
                <td>{d.email ?? '—'}</td>
                {canEdit && (
                  <td>
                    <button className="btn btn-ghost small-btn" onClick={() => remove(d.id)}>Eliminar</button>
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
