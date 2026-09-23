export default function ModuloEnConstruccion({ nombre }: { nombre: string }) {
  return (
    <div className="center col">
      <h1>🚧 {nombre}</h1>
      <p className="muted">
        Este módulo se implementará en las siguientes fases del proyecto.
      </p>
    </div>
  )
}