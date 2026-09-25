import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Icon from '../components/Icon'

export default function Login() {
  const { login, token } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (token) return <Navigate to="/" replace />

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(username.trim(), password)
      navigate('/', { replace: true })
    } catch (requestError: unknown) {
      const apiError = requestError as { response?: { status?: number } }
      setError(apiError.response?.status === 401
        ? 'El usuario o la contraseña no son correctos.'
        : 'No pudimos conectar con el servidor. Verifica que la API esté activa.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-showcase" aria-label="Presentación de SYSACADEMIC">
        <span className="login-orbit"/><span className="login-orbit-small"/>
        <div className="login-brand">
          <span className="login-logo"><Icon name="shield" size={22}/></span>
          <strong>SYS ACADEMIC</strong>
        </div>

        <div className="showcase-copy">
          <span className="showcase-kicker">Plataforma académica</span>
          <h1>Toda tu institución,<br/>en una sola mirada.</h1>
          <p>Información académica clara para que cada decisión tenga contexto y cada avance sea visible.</p>
        </div>

        <div className="showcase-footer">
          <span className="showcase-accent"/>
          <div className="showcase-steps"><span>01 / Control</span><span>02 / Conexión</span><span>03 / Progreso</span></div>
        </div>
      </section>

      <section className="login-panel">
        <form className="login-card" onSubmit={handleSubmit}>
          <div className="login-mobile-brand"><span className="login-logo"><Icon name="shield" size={20}/></span><strong>SYS ACADEMIC</strong></div>
          <header className="login-heading">
            <span className="login-kicker">Acceso seguro</span>
            <h2>Bienvenido de vuelta</h2>
            <p>Ingresa las credenciales asignadas por tu institución.</p>
          </header>

          <div className="credential-fields">
            <label>Usuario
              <div className="field-with-icon"><Icon name="users" size={18}/><input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" placeholder="Tu nombre de usuario" required autoFocus /></div>
            </label>
            <label>Contraseña
              <div className="field-with-icon"><Icon name="shield" size={18}/><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" placeholder="••••••••" required /><button type="button" onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Ocultar' : 'Ver'}</button></div>
            </label>
          </div>

          {error && <p className="error alert-message">{error}</p>}
          <button className="login-submit" disabled={busy}>
            {busy ? <><span className="spinner"/> Validando acceso…</> : <>Ingresar al espacio <Icon name="arrow" size={18}/></>}
          </button>
          <p className="login-legal"><Icon name="shield" size={14}/> Autenticación conectada al backend · Acceso protegido por rol</p>
        </form>
      </section>
    </main>
  )
}
