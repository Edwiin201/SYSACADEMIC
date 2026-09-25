import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, ROLE_META, type RoleCode } from '../lib/access'
import PageHeader from '../components/PageHeader'

interface User {
  id: number
  username: string
  email: string
  full_name: string
  role: string
  role_code: string
  is_active: boolean
  created_at: string
}

const ROLES = [
  { value: 'super_admin', label: 'Superadministrador', superOnly: true },
  { value: 'admin_institucional', label: 'Administrador institucional' },
  { value: 'docente', label: 'Docente' },
  { value: 'estudiante', label: 'Estudiante' },
  { value: 'apoderado', label: 'Apoderado' },
]

const ROLE_BADGE: Record<string, string> = {
  admin: 'badge',
  docente: 'badge',
  estudiante: 'badge',
  representante: 'badge',
}

export default function Usuarios() {
  const { user } = useAuth()
  if (user?.role !== 'admin') {
    return (
      <div className="module-page">
        <PageHeader
          icon="shield"
          eyebrow="Seguridad y acceso"
          title="Usuarios y permisos"
          description="Solo el administrador puede gestionar las cuentas institucionales."
        />
      </div>
    )
  }

  return <UsuariosAdmin roleCode={getRoleCode(user)} />
}

function UsuariosAdmin({ roleCode }: { roleCode: RoleCode }) {
  const { institution } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [form, setForm] = useState({
    username: '',
    email: '',
    full_name: '',
    password: '',
    role: 'docente',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  function load() {
    api.get<User[]>('/auth/users').then((res) => setUsers(res.data))
  }
  useEffect(load, [])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await api.post('/auth/users', form)
      setMessage(`Usuario ${form.username} creado correctamente.`)
      setForm({ username: '', email: '', full_name: '', password: '', role: 'docente' })
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al crear el usuario')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="module-page">
      <PageHeader
        icon="shield"
        eyebrow="Seguridad y acceso"
        title="Usuarios y permisos"
        description="Gestiona las cuentas institucionales y asigna el nivel de acceso adecuado a cada persona."
      />

      <section className="role-matrix">
        {(Object.entries(ROLE_META) as [RoleCode, (typeof ROLE_META)[RoleCode]][]).map(([code, meta]) => (
          <article key={code} className={code === roleCode ? 'current' : ''}>
            <span>{code.replace('_', ' ')}</span><strong>{meta.label}</strong><small>{meta.scope}</small>
          </article>
        ))}
      </section>

      <form onSubmit={handleSubmit} className="form-grid card">
        <h2 className="full">Nuevo usuario</h2>
        <label>
          Nombre de usuario *
          <input
            placeholder="Ej.: prof.maria"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            required
          />
        </label>
        <label>
          Nombre completo *
          <input
            placeholder="Ej.: María López"
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            required
          />
        </label>
        <label>
          Correo *
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
        </label>
        <label>
          Contraseña *
          <input
            type="text"
            placeholder="Mínimo 6 caracteres"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
        </label>
        <label className="full">
          Rol *
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {ROLES.filter((role) => !role.superOnly || roleCode === 'SUPERADMIN').map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
        </label>
        {error && <p className="error full">{error}</p>}
        {message && <p className="ok full">{message}</p>}
        <p className="hint full">
          Los usuarios quedarán vinculados a:{' '}
          <strong>{institution?.name ?? 'la primera institución'}</strong>. Si
          eres superadministrador, cambia la institución activa con el selector
          superior antes de crear sus usuarios.
        </p>
        <button className="btn btn-primary full" disabled={busy}>
          {busy ? 'Creando…' : 'Crear usuario'}
        </button>
      </form>

      <h3>Usuarios del sistema</h3>
      {users.length === 0 ? (
        <p className="muted">Aún no hay usuarios.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Usuario</th>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.username}</strong></td>
                <td>{u.full_name}</td>
                <td>{u.email}</td>
                <td>
                  <span className={ROLE_BADGE[u.role] ?? 'badge'}>
                    {u.role_code && ROLE_META[u.role_code as RoleCode]?.label || ROLES.find((r) => r.value === u.role)?.label || u.role}
                  </span>
                </td>
                <td>{u.is_active ? <span className="badge">Activo</span> : 'Inactivo'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
