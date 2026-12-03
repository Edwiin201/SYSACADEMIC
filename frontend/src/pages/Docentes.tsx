import { useEffect, useState, type FormEvent } from 'react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import PageHeader from '../components/PageHeader'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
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
  address?: string | null
  username: string | null
}

const TIPO_DOC = ['dni', 'carnet', 'pasaporte', 'otros']

type ModalState = { mode: 'create' } | { mode: 'edit'; row: Docente } | null

const EMPTY_FORM = {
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
}

export default function Docentes() {
  const { user } = useAuth()
  const canEdit = hasAnyPermission(user, ['docentes:gestionar'])
  const [items, setItems] = useState<Docente[]>([])
  const [modal, setModal] = useState<ModalState>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [editForm, setEditForm] = useState({
    code: '',
    specialty: '',
    hire_date: '',
    is_active: true,
    phone: '',
    email: '',
    address: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Docente | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function load() {
    api.get<Docente[]>('/people/docentes').then((res) => setItems(res.data))
  }
  useEffect(load, [])

  function update(field: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  function openCreate() {
    setForm(EMPTY_FORM)
    setError('')
    setModal({ mode: 'create' })
  }

  function openEdit(row: Docente) {
    setEditForm({
      code: row.code ?? '',
      specialty: row.specialty ?? '',
      hire_date: row.hire_date ?? '',
      is_active: row.is_active,
      phone: row.phone ?? '',
      email: row.email ?? '',
      address: row.address ?? '',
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
      setNotice(`Docente ${form.first_name} ${form.last_name} registrado correctamente.`)
      setModal(null)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al registrar el docente')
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
      await api.put(`/people/docentes/${modal.row.id}`, {
        code: editForm.code || null,
        specialty: editForm.specialty || null,
        hire_date: editForm.hire_date || null,
        is_active: editForm.is_active,
        phone: editForm.phone || null,
        email: editForm.email || null,
        address: editForm.address || null,
      })
      setNotice(`Docente ${modal.row.last_name}, ${modal.row.first_name} actualizado.`)
      setModal(null)
      load()
    } catch (err: unknown) {
      const e = err as { response?: { data?: { detail?: string } } }
      setError(e.response?.data?.detail ?? 'Error al actualizar el docente')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    setDeleteError('')
    try {
      await api.delete(`/people/docentes/${pendingDelete.id}`)
      setNotice(`Docente ${pendingDelete.last_name}, ${pendingDelete.first_name} eliminado.`)
      setPendingDelete(null)
      load()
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
    <div className="module-page">
      <PageHeader
        icon="teacher"
        eyebrow="Talento institucional"
        title="Docentes"
        description="Administra la información profesional, el contacto y el acceso de cada docente."
      />

      {notice && <p className="ok">{notice}</p>}

      <div className="toolbar">
        <h2>Docentes registrados</h2>
        {canEdit && (
          <button className="btn btn-primary" onClick={openCreate}>
            <Icon name="plus" size={16} /> Crear docente
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">Aún no hay docentes registrados.</p>
      ) : (
        <div className="card panel">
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
                    {!d.is_active && <span className="badge badge-warn"> Inactivo</span>}
                  </td>
                  <td>{d.document_type.toUpperCase()}: {d.document_number}</td>
                  <td>{d.specialty ?? '—'}</td>
                  <td>{d.code}</td>
                  <td>{d.username ?? '—'}</td>
                  <td>{d.email ?? '—'}</td>
                  {canEdit && (
                    <td>
                      <div className="row-actions">
                        <button className="btn-icon" onClick={() => openEdit(d)} title="Editar">
                          <Icon name="edit" size={14} /> Editar
                        </button>
                        <button
                          className="btn-icon danger"
                          onClick={() => setPendingDelete(d)}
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

      {/* Modal crear / editar */}
      <Modal
        open={modal !== null}
        title={modal?.mode === 'create' ? 'Nuevo docente' : 'Editar docente'}
        description={
          modal?.mode === 'edit'
            ? `${modal.row.last_name}, ${modal.row.first_name}`
            : 'Completa los datos profesionales del docente.'
        }
        onClose={() => setModal(null)}
        size="lg"
      >
        {modal?.mode === 'create' ? (
          <form onSubmit={handleCreate} className="form-grid">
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
            <button className="btn btn-primary full" disabled={busy}>
              {busy ? 'Guardando…' : 'Registrar docente'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleEdit} className="form-grid">
            <label>
              Código del docente
              <input value={editForm.code} onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))} />
            </label>
            <label>
              Especialidad
              <input value={editForm.specialty} onChange={(e) => setEditForm((f) => ({ ...f, specialty: e.target.value }))} />
            </label>
            <label>
              Fecha de ingreso
              <input type="date" value={editForm.hire_date} onChange={(e) => setEditForm((f) => ({ ...f, hire_date: e.target.value }))} />
            </label>
            <label>
              Estado
              <select
                value={editForm.is_active ? '1' : '0'}
                onChange={(e) => setEditForm((f) => ({ ...f, is_active: e.target.value === '1' }))}
              >
                <option value="1">Activo</option>
                <option value="0">Inactivo</option>
              </select>
            </label>
            <label>
              Teléfono
              <input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} />
            </label>
            <label>
              Correo
              <input type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} />
            </label>
            <label className="full">
              Dirección
              <input value={editForm.address} onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))} />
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
        title="Eliminar docente"
        message={
          pendingDelete ? (
            <>
              ¿Seguro de eliminar a <strong>{pendingDelete.last_name}, {pendingDelete.first_name}</strong>?{' '}
              No se eliminará si tiene horarios, asignaciones o datos relacionados.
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