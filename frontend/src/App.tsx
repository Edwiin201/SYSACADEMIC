import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Institucion from './pages/Institucion'
import Academico from './pages/Academico'
import Docentes from './pages/Docentes'
import Estudiantes from './pages/Estudiantes'
import Notas from './pages/Notas'
import Asistencia from './pages/Asistencia'
import Horarios from './pages/Horarios'
import Pagos from './pages/Pagos'
import Usuarios from './pages/Usuarios'

export default function App() {
  const { loading } = useAuth()

  if (loading) return <div className="center">Cargando…</div>

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/institucion" element={<Institucion />} />
          <Route path="/academico" element={<Academico />} />
          <Route path="/docentes" element={<Docentes />} />
          <Route path="/estudiantes" element={<Estudiantes />} />
          <Route path="/notas" element={<Notas />} />
          <Route path="/asistencia" element={<Asistencia />} />
          <Route path="/horarios" element={<Horarios />} />
          <Route path="/pagos" element={<Pagos />} />
          <Route path="/usuarios" element={<Usuarios />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}