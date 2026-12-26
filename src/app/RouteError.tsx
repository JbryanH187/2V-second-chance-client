import { Link, useRouteError } from "react-router";

export function RouteError() {
  const error = useRouteError();
  const message = error instanceof Error ? error.message : "Error desconocido";
  return (
    <div className="pg pg--narrow" role="alert">
      <h1 tabIndex={-1}>Algo salió mal</h1>
      <p className="hint" style={{ marginTop: "0.75rem" }}>No pudimos mostrar esta pantalla. Recarga la página o vuelve al inicio.</p>
      <p className="hint">{message}</p>
      <button type="button" className="btn" style={{ marginTop: "1.25rem" }} onClick={() => window.location.reload()}>
        Recargar
      </button>
      <Link className="btn btn--q" to="/">Ir al inicio</Link>
    </div>
  );
}
