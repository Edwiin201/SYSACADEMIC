import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import { getRoleCode, ROLE_META, type RoleCode } from '../lib/access'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'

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
  { value: 'admin_institucional', label: 'Administrador institucional', superOnly: false },
  { value: 'docente', label: 'Docente', superOnly: false },
  { value: 'estudiante', label: 'Estudiante', superOnly: false },
  { value: 'apoderado', label: 'Apoderado', superOnly: false },
]

const ROLE_CODE_TO_VALUE: Record<string, string> = {
  SUPERADMIN: 'super_admin',
  ADMIN_INSTITUCION: 'admin_institucional',
  DOCENTE: 'docente',
  ESTUDIANTE: 'estudiante',
  APODERADO: 'apoderado',
}

const ROLE_BADGE: Record<string, string> = {
  admin: 'badge',
  docente: 'badge',
  estudiante: 'badge',
  representante: 'badge',
}

type ModalState =
  | { mode: 'create' }
  | { mode: 'edit'; row: User }
  | null

const EMPTY_FORM = {
  username: '',
  email: '',
  full_name: '',
  password: '',
  role: 'docente',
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

  return <UsuariosAdmin roleCode={getRoleCode(user)} currentUserId={user.id} />
}

function UsuariosAdmin({
  roleCode,
  currentUserId,
}: {
  roleCode: RoleCode
  currentUserId: number
}) {
  const { institution } = useAuth()
  const [users, setUsers] = useState<User[]>([])
  const [modal, setModal] = useState<ModalState>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editForm, setEditForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'docente',
    is_active: true,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<User | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load() {
    api.get<User[]>('/auth/users').then((res) => setUsers(res.data))
  }
  useEffect(load, [])

  function openCreate() {
    setForm(EMPTY_FORM)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: User) {
    setEditForm({
      full_name: row.full_name,
      email: row.email,
      password: '',
      role: ROLE_CODE_TO_VALUE[row.role_code] ?? 'docente',
      is_active: row.is_active,
    })
    setError('')
    setModal({ mode: 'edit', row })
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api.post('/auth/users', form)
      setNotice(`Usuario ${form.username} creado correctamente.`)
      setModal(null)
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al crear el usuario')
    } finally {
      setBusy(false)
    }
  }

  async function handleEdit(e: FormEvent) {
    e.preventDefault()
    if (modal?.mode !== 'edit') return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const payload: Record<string, unknown> = {
        full_name: editForm.full_name,
        email: editForm.email,
        role: editForm.role,
        is_active: editForm.is_active,
      }
      if (editForm.password) payload.password = editForm.password
      await api.put(`/auth/users/${modal.row.id}`, payload)
      setNotice(`Usuario ${modal.row.username} actualizado.`)
      setModal(null)
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setError(ex.response?.data?.detail ?? 'Error al actualizar el usuario')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/auth/users/${pendingDelete.id}`)
      setNotice(`Usuario ${pendingDelete.username} eliminado.`)
      setPendingDelete(null)
      load()
    } catch (err: unknown) {
      const ex = err as { response?: { data?: { detail?: string } } }
      setDeleteError(
        ex.response?.data?.detail ??
          'No se pudo eliminar. Verifica que no tenga datos relacionados.',
      )
    } finally {
      setDeleteBusy(false)
    }
  }

  const canDeleteUser = (u: User) => u.id !== currentUserId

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

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Usuarios del sistema</h2>
        <button className="btn btn-primary" onClick={openCreate}>
          <Icon name="plus" size={16} /> Crear usuario
        </button>
      </div>

      <p className="hint">
        Los usuarios quedarán vinculados a:{' '}
        <strong>{institution?.name ?? 'la primera institución'}</strong>. Si
        eres superadministrador, cambia la institución activa con el selector
        superior antes de crear sus usuarios.
      </p>

      {users.length === 0 ? (
        <p className="muted">Aún no hay usuarios.</p>
      ) : (
        <div className="card panel">
          <table>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Rol</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.username}</strong>
                    {u.id === currentUserId && <span className="badge">Tú</span>}
                  </td>
                  <td>{u.full_name}</td>
                  <td>{u.email}</td>
                  <td>
                    <span className={ROLE_BADGE[u.role] ?? 'badge'}>
                      {u.role_code && ROLE_META[u.role_code as RoleCode]?.label || ROLES.find((r) => r.value === u.role)?.label || u.role}
                    </span>
                  </td>
                  <td>{u.is_active ? <span className="badge">Activo</span> : <span className="badge badge-warn">Inactivo</span>}</td>
                  <td>
                    <div className="row-actions">
                      <button className="btn-icon" onClick={() => openEdit(u)} title="Editar">
                        <Icon name="edit" size={14} /> Editar
                      </button>
                      <button
                        className="btn-icon danger"
                        onClick={() => setPendingDelete(u)}
                        title="Eliminar"
                        disabled={!canDeleteUser(u)}
                      >
                        <Icon name="trash" size={14} /> Eliminar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal crear / editar */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nuevo usuario' : `Editar usuario: ${modal?.mode === 'edit' ? modal.row.username : ''}`}
        description={
          modal?.mode === 'edit'
            ? 'Cambia datos, rol o estado. La contraseña solo se actualiza si la rellena.'
            : 'Define las credenciales y el nivel de acceso.'
        }
        onClose={() => setModal(null)}
      >
        {modal?.mode === 'create' ? (
          <form onSubmit={handleCreate} className="form-grid">
            <label className="full">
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
            <label className="full">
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
                {ROLES.filter((r) => !r.superOnly || roleCode === 'SUPERADMIN').map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </label>
            {error && <p className="error full">{error}</p>}
            <button className="btn btn-primary full" disabled={busy}>
              {busy ? 'Creando…' : 'Crear usuario'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleEdit} className="form-grid">
            <label className="full">
              Nombre completo *
              <input
                value={editForm.full_name}
                onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                required
              />
            </label>
            <label className="full">
              Correo *
              <input
                type="email"
                value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                required
              />
            </label>
            <label className="full">
              Contraseña (opcional)
              <input
                type="text"
                placeholder="Déjala vacía para no cambiarla"
                value={editForm.password}
                onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
              />
            </label>
            <label>
              Rol *
              <select
                value={editForm.role}
                onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
              >
                {ROLES.filter((r) => !r.superOnly || roleCode === 'SUPERADMIN').map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </label>
            <label>
              Estado
              <select
                value={editForm.is_active ? '1' : '0'}
                onChange={(e) => setEditForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo (no puede iniciar sesión)</option>
              </select>
            </label>
            {error && <p className="error full">{error}</p>}
            <button className="btn btn-primary full" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </form>
        )}
      </Modal>

      {/* Confirmación de borrado */}
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar usuario"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar a <strong>{pendingDelete.full_name}</strong> ({pendingDelete.username})?{' '}
              No se eliminará si está vinculado a un docente, estudiante o apoderado.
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