import { Link } from "react-router";
import { useMutationState } from "@tanstack/react-query";
import { useSession, useUser } from "../auth/session";
import { LISTING_KEY, useSendingKeys, type ListingVars } from "./listing-queue";
import { problems, useProblems } from "./problems";

/** Queued (unsent) listings, as they are now: the entries with background = true that are still pending. */
function useQueuedListings(userId: string | undefined): ListingVars[] {
  const all = useMutationState({
    filters: { mutationKey: LISTING_KEY, status: "pending" },
    select: (m) => m.state.variables as ListingVars | undefined,
  });
  return all.filter((v): v is ListingVars => !!v && v.background && (userId === undefined || v.userId === userId));
}

const KIND_LABEL: Record<ListingVars["kind"], string> = { create: "Anuncio nuevo", edit: "Cambios en un anuncio" };

/** "Pendientes" (waiting to be sent) and "Pendientes con problema" (the server refused them; server wins). */
export function PendingSections() {
  const user = useUser();
  const queued = useQueuedListings(user?.id);
  const sending = useSendingKeys();
  const failed = useProblems(user?.id);

  return (
    <>
      {queued.length > 0 ? (
        <section className="queue" aria-labelledby="queue-title">
          <h2 id="queue-title">Pendientes</h2>
          <p className="queue__lede">Se enviarán solos cuando haya conexión. No pierdes nada si cierras la app.</p>
          <ul className="queue__list">
            {queued.map((v) => (
              <li key={v.idempotencyKey} className="qrow">
                <div className="qrow__main">
                  <h3 className="qrow__title">{v.title}</h3>
                  <p className="qrow__meta">{KIND_LABEL[v.kind]}</p>
                </div>
                <p className={sending.has(v.idempotencyKey) ? "qrow__state qrow__state--sending" : "qrow__state"}>
                  {sending.has(v.idempotencyKey) ? "Enviando…" : "En espera"}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {failed.length > 0 ? (
        <section className="queue queue--problem" aria-labelledby="problems-title">
          <h2 id="problems-title">Pendientes con problema</h2>
          <p className="queue__lede">El servidor no pudo aplicar estos envíos. Gana la versión del servidor: nada se vuelve a intentar solo.</p>
          <ul className="queue__list">
            {failed.map((p) => (
              <li key={p.id} className="qrow">
                <div className="qrow__main">
                  <h3 className="qrow__title">{p.title}</h3>
                  <p className="qrow__meta">{p.kind === "edit" ? "Cambios en un anuncio" : "Anuncio nuevo"}</p>
                  <p className="qrow__message">{p.message}</p>
                </div>
                <div className="qrow__actions">
                  {p.canOpen && p.itemId ? (
                    <Link to={`/mis-anuncios/${p.itemId}/editar`}>
                      Abrir anuncio<span className="visually-hidden">: {p.title}</span>
                    </Link>
                  ) : null}
                  <button type="button" onClick={() => problems.remove(p.id)}>
                    Descartar<span className="visually-hidden">: {p.title}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/** On /entrar: the token ended while listings were waiting. Logging in sends them. */
export function QueuedLoginNotice() {
  const session = useSession();
  const queued = useQueuedListings(undefined);
  if (session || queued.length === 0) return null;
  return (
    <p className="hint" role="status">
      Tienes anuncios guardados sin enviar. Entra con tu cuenta y se enviarán solos.
    </p>
  );
}
