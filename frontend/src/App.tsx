import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Institucion from './pages/Institucion'
import Academico from './pages/Academico'
import ModuloEnConstruccion from './pages/ModuloEnConstruccion'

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
          <Route
            path="/estudiantes"
            element={<ModuloEnConstruccion nombre="Estudiantes y Matrícula" />}
          />
          <Route
            path="/notas"
            element={<ModuloEnConstruccion nombre="Notas y Calificaciones" />}
          />
          <Route
            path="/asistencia"
            element={<ModuloEnConstruccion nombre="Asistencia" />}
          />
          <Route
            path="/horarios"
            element={<ModuloEnConstruccion nombre="Horarios" />}
          />
          <Route
            path="/pagos"
            element={<ModuloEnConstruccion nombre="Pagos y Cobros" />}
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}