import { Link } from "react-router";

export function Component() {
  return (
    <div className="pg pg--narrow">
      <title>No encontrada · 2V</title>
      <h1 tabIndex={-1}>No encontramos esta página</h1>
      <p className="hint" style={{ margin: "0.75rem 0 1.25rem" }}>El enlace puede estar mal escrito o el artículo ya no existe.</p>
      <Link className="btn" to="/buscar">Buscar artículos</Link>
    </div>
  );
}
