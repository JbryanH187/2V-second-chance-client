import { useId, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "../api/client";
import { login } from "../api/items";
import { safeNext, session, useUser } from "../auth/session";
import { isThrottled, throttledText } from "../lib/throttle";
import { ErrorText } from "../components/ErrorText";
import { QueuedLoginNotice } from "../offline/PendingSections";
import "../styles/sell.css";

const DEMO_USERS = [
  ["admin", "admin", "administración"],
  ["vendedor", "vendedor", "publica y administra anuncios"],
  ["comprador", "comprador", "aparta artículos"],
  ["comprador2", "comprador2", "compite por el mismo artículo"],
] as const;

export function Component() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const user = useUser();
  const errorId = useId();
  const userRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (user) return <Navigate to={next} replace />;

  const submit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await login(username.trim(), password);
      session.set({ token: res.token, user: res.user });
      void navigate(next, { replace: true });
    } catch (err) {
      setPending(false);
      if (err instanceof ApiError && err.status === 401) setError("Usuario o contraseña incorrectos. Revísalos e inténtalo de nuevo.");
      else if (isThrottled(err)) setError(throttledText.login(err));
      else if (err instanceof ApiError && err.isNetwork) setError("No hay conexión. Necesitas red para entrar.");
      else setError("No pudimos iniciar sesión. Inténtalo de nuevo en un momento.");
      userRef.current?.focus();
    }
  };

  return (
    <div className="pg pg--narrow">
      <title>Entrar · 2V</title>
      <h1 tabIndex={-1}>Entrar</h1>
      <p className="hint" style={{ marginTop: "0.5rem" }}>Entra para vender, apartar y escribirle a quien vende.</p>
      <QueuedLoginNotice />
      <form className="login" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label className="field__label" htmlFor="username">Usuario</label>
          <input
            id="username"
            ref={userRef}
            className="fi"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="password">Contraseña</label>
          <input
            id="password"
            className="fi"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
        </div>
        {error ? (
          <div role="alert">
            <ErrorText id={errorId}>{error}</ErrorText>
          </div>
        ) : null}
        <button type="submit" className="btn" disabled={pending || !username.trim() || !password}>
          {pending ? "Entrando…" : "Entrar"}
        </button>
      </form>

      <section className="demo" aria-labelledby="demo-title">
        <h2 id="demo-title">Usuarios de demostración</h2>
        <p>Es una demo: la contraseña es igual al usuario. Toca uno para llenar el formulario.</p>
        <ul>
          {DEMO_USERS.map(([u, p, what]) => (
            <li key={u}>
              <button
                type="button"
                onClick={() => {
                  setUsername(u);
                  setPassword(p);
                }}
              >
                <span>Usar {u}</span>
                <small>
                  <span className="vh">, </span>
                  {what}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
