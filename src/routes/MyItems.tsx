import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { cancelReservation, deleteItem, pauseItem, publishItem, sellItem } from "../api/items";
import { ownItemsQuery, reservationsQuery } from "../api/queries";
import type { Conversation, OwnItem } from "../api/types";
import { session, useUser } from "../auth/session";
import { clearSessionCache } from "../auth/session-cache";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Sheet";
import { Shot } from "../components/Shot";
import { useConversations } from "../hooks/use-conversations";
import { useNow } from "../hooks/use-now";
import { useOnline } from "../hooks/use-online";
import { STATUS_LABEL, label } from "../lib/domain";
import { displayName, formatPrice } from "../lib/format";
import { formatLeft, formatWhen, secondsUntil } from "../lib/time";
import { PendingSections } from "../offline/PendingSections";
import { useNavigate } from "react-router";
import "../styles/sell.css";
import { InstallEntry } from "../components/InstallEntry";

/** Which actions the state machine allows (api: draft -> published <-> paused, unless an admin paused it; reserved and sold are read-only). */
export function actionsFor(status: OwnItem["status"], pausedByAdmin = false): { publish: boolean; pause: boolean; edit: boolean; remove: boolean } {
  const mutable = status === "draft" || status === "published" || status === "paused";
  return {
    publish: status === "draft" || (status === "paused" && !pausedByAdmin),
    pause: status === "published",
    edit: mutable,
    remove: mutable,
  };
}

type Seg = "vendo" | "aparte";

function Unread({ n }: { n: number }) {
  return n > 0 ? <span className="dot" aria-label={`, ${n} sin leer`}>{n}</span> : null;
}

function SegTabs({ seg, unread }: { seg: Seg; unread: Record<Seg, number> }) {
  return (
    <nav className="seg" aria-label="Qué ver">
      <Link to="/mis-anuncios" {...(seg === "vendo" ? { "aria-current": "page" as const } : {})} replace>
        Vendo
        <Unread n={unread.vendo} />
      </Link>
      <Link to="/mis-anuncios?ver=aparte" {...(seg === "aparte" ? { "aria-current": "page" as const } : {})} replace>
        Aparté
        <Unread n={unread.aparte} />
      </Link>
    </nav>
  );
}

/** Per-item sheet: only the actions the state allows today. */
/** What a row needs: a listing of mine, or the item of one of my reservations. */
type Selling = Pick<OwnItem, "id" | "title" | "imagePath" | "priceCents" | "status" | "pausedByAdmin">;

function OwnSheet({ item, conversation, onClose, onError }: {
  item: Selling | null;
  conversation: Conversation | undefined;
  onClose: () => void;
  onError: (m: string) => void;
}) {
  const queryClient = useQueryClient();
  const online = useOnline();
  const [sure, setSure] = useState<string | null>(null);
  const acts = item ? actionsFor(item.status, item.pausedByAdmin) : null;

  useEffect(() => setSure(null), [item?.id]);

  const done = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["me"] }),
    queryClient.invalidateQueries({ queryKey: ["items"] }),
  ]);
  const fail = (err: unknown) => {
    onClose();
    if (err instanceof ApiError && err.status === 401) return;
    if (err instanceof ApiError && err.status === 409) {
      onError("El anuncio cambió de estado (por ejemplo, alguien lo apartó). Actualizamos la lista.");
      void done();
    } else onError("No pudimos completar la acción. Inténtalo de nuevo.");
  };
  const run = (fn: () => Promise<unknown>) => ({
    mutationFn: fn,
    onSuccess: async () => { onClose(); await done(); },
    onError: fail,
  });
  const publish = useMutation(run(() => publishItem(item!.id)));
  const pause = useMutation(run(() => pauseItem(item!.id)));
  const remove = useMutation(run(() => deleteItem(item!.id)));
  const sell = useMutation(run(() => sellItem(item!.id)));
  const release = useMutation(run(() => cancelReservation(item!.id)));
  const busy = publish.isPending || pause.isPending || remove.isPending || sell.isPending || release.isPending;

  if (!item || !acts) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;

  const confirm = (id: string, again: string, go: () => void, text: string) => (
    <button
      type="button"
      className="act bad"
      disabled={busy}
      onClick={() => {
        if (sure !== id) setSure(id);
        else go();
      }}
    >
      {sure === id ? again : text}
    </button>
  );

  return (
    <Sheet open onClose={onClose} title={displayName(item.title)} noClose>
      <p className="sheet__sub">{label(STATUS_LABEL, item.status)}, {formatPrice(item.priceCents)}</p>
      {item.pausedByAdmin ? <p className="hint">Lo pausó el equipo de 2V. Solo el equipo puede volver a publicarlo.</p> : null}
      <Link className="act" to={`/articulo/${item.id}`}>Ver el artículo</Link>
      {conversation ? <Link className="act" to={`/chat/${conversation.id}`}>Abrir el chat</Link> : null}
      {acts.publish ? (
        <button type="button" className="act" disabled={busy} onClick={() => publish.mutate()}>
          {item.status === "draft" ? "Publicar" : "Volver a publicar"}
        </button>
      ) : null}
      {acts.pause ? <button type="button" className="act" disabled={busy} onClick={() => pause.mutate()}>Pausar</button> : null}
      {acts.edit ? <Link className="act" to={`/mis-anuncios/${item.id}/editar`}>Editar</Link> : null}
      {item.status === "reserved" ? (
        <>
          <button type="button" className="act" disabled={busy || !online} onClick={() => (sure === "sell" ? sell.mutate() : setSure("sell"))}>
            {sure === "sell" ? "Toca otra vez para confirmar la venta" : "Ya lo vendí"}
          </button>
          <button type="button" className="act" disabled={busy} onClick={() => release.mutate()}>Cancelar el apartado</button>
        </>
      ) : null}
      {acts.remove ? confirm("x", "Toca otra vez para eliminar", () => remove.mutate(), "Eliminar") : null}
      <button type="button" className="act" onClick={onClose}>Cerrar</button>
    </Sheet>
  );
}

function SellingList({ onError }: { onError: (m: string) => void }) {
  const user = useUser();
  const query = useInfiniteQuery(ownItemsQuery(user?.id ?? ""));
  const conversations = useConversations();
  const [open, setOpen] = useState<Selling | null>(null);
  const listed: Selling[] = query.data?.pages.flatMap((p) => p.items) ?? [];
  // Listings load by pages, newest first: a reservation further down must not hide behind "Ver más".
  const far = (conversations.data?.items ?? []).filter((c) => c.role === "seller" && !c.closedAt && !listed.some((i) => i.id === c.item.id));
  const items: Selling[] = query.data ? [...far.map((c) => c.item), ...listed] : [];
  const now = useNow(items.some((i) => i.status === "reserved"));
  const chatOf = (itemId: string) => conversations.data?.items.find((c) => c.role === "seller" && c.item.id === itemId && !c.closedAt);
  // The reserved ones go first, with their time left.
  const sorted = [...items.filter((i) => i.status === "reserved"), ...items.filter((i) => i.status !== "reserved")];

  return (
    <>
      {query.isPending ? <p aria-busy="true" className="hint">Cargando lo que vendes…</p> : null}
      {query.isError ? (
        <div className="none" role="alert">
          <p>No pudimos cargar tus anuncios.</p>
          <button type="button" className="btn" onClick={() => void query.refetch()}>Reintentar</button>
        </div>
      ) : null}
      {query.isSuccess && items.length === 0 ? (
        <div className="rows"><div className="empty">
          <p>Todavía no tienes anuncios.</p>
          <Link className="btn" to="/vender">Vender un artículo</Link>
        </div></div>
      ) : null}
      {sorted.length > 0 ? (
        <ul className="rows">
          {sorted.map((item) => {
            const c = chatOf(item.id);
            const left = item.status === "reserved" && c?.holdUntil ? secondsUntil(c.holdUntil, now) : null;
            return (
              <li key={item.id}>
                <button type="button" className="row" onClick={() => setOpen(item)}>
                  <Shot mini path={item.imagePath} alt="" name={displayName(item.title)} className="rowpic" />
                  <span>
                    <span className="n">{displayName(item.title)}</span>
                    <span className={`s${item.status === "reserved" ? " hot" : ""}`}>
                      {item.status === "reserved" ? <i className="bat" aria-hidden="true" /> : null}
                      {c?.meeting?.status === "accepted"
                        ? `Se ven ${formatWhen(c.meeting.at, now)}`
                        : `${label(STATUS_LABEL, item.status)}${left != null ? `, ${formatLeft(left)}` : ""}`}
                      {c && c.unread > 0 ? `, ${c.unread} sin leer` : ""}
                    </span>
                  </span>
                  <Icon name="chev" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {query.hasNextPage ? (
        <button type="button" className="more" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          {query.isFetchingNextPage ? "Cargando…" : "Ver más"}
        </button>
      ) : null}
      <OwnSheet item={open} conversation={open ? chatOf(open.id) : undefined} onClose={() => setOpen(null)} onError={onError} />
    </>
  );
}

function HeldList() {
  const user = useUser();
  const reservations = useQuery(reservationsQuery(user?.id ?? ""));
  const conversations = useConversations();
  const now = useNow(true);
  const chats = (conversations.data?.items ?? []).filter((c) => c.role === "buyer");
  const open = chats.filter((c) => !c.closedAt);
  const closed = chats.filter((c) => c.closedAt);
  const chatIds = new Set(chats.map((c) => c.item.id));
  // A reservation whose conversation did not load (or is from before chats) still shows, linking to the item.
  const bare = (reservations.data?.items ?? []).filter((r) => !chatIds.has(r.id));
  const loading = reservations.isPending || conversations.isPending;
  // Reserved first, soonest deadline first.
  const byDeadline = (a: Conversation, b: Conversation) => (Date.parse(a.holdUntil ?? "") || Infinity) - (Date.parse(b.holdUntil ?? "") || Infinity);

  const row = (c: Conversation) => {
    const left = c.holdUntil ? secondsUntil(c.holdUntil, now) : null;
    return (
      <li key={c.id}>
        <Link className="row" to={`/chat/${c.id}`}>
          <Shot mini path={c.item.imagePath} alt="" name={displayName(c.item.title)} />
          <span>
            <span className="n">{displayName(c.item.title)}</span>
            <span className={`s${c.closedAt ? "" : " hot"}`}>
              {c.closedAt ? (
                "Terminó"
              ) : (
                <>
                  <i className="bat" aria-hidden="true" />
                  {c.meeting?.status === "accepted" ? `Se ven ${formatWhen(c.meeting.at)}` : left != null ? `Tuyo, ${formatLeft(left)}` : "Apartado"}
                </>
              )}
            </span>
            {c.lastMessage ? (
              <span className={`s${c.unread > 0 ? " new" : ""}`}>
                {c.unread > 0 ? `${c.unread} sin leer, ` : ""}{c.lastMessage.mine ? "Tú: " : ""}{c.lastMessage.body}
              </span>
            ) : null}
          </span>
          <Icon name="chev" />
        </Link>
      </li>
    );
  };

  return (
    <>
      {loading ? <p aria-busy="true" className="hint">Cargando lo que apartaste…</p> : null}
      {reservations.isError && conversations.isError ? (
        <div className="none" role="alert">
          <p>No pudimos cargar tus apartados.</p>
          <button type="button" className="btn" onClick={() => { void reservations.refetch(); void conversations.refetch(); }}>Reintentar</button>
        </div>
      ) : null}
      {!loading && chats.length === 0 && bare.length === 0 && !reservations.isError ? (
        <div className="rows"><div className="empty"><p>Todavía no apartas nada.</p><Link className="btn" to="/buscar">Buscar algo</Link></div></div>
      ) : null}
      <ul className="rows">
        {[...open].sort(byDeadline).map(row)}
        {bare.map((r) => (
          <li key={r.id}>
            <Link className="row" to={`/articulo/${r.id}`}>
              <Shot mini path={r.imagePath} alt="" name={displayName(r.title)} />
              <span>
                <span className="n">{displayName(r.title)}</span>
                <span className="s hot"><i className="bat" aria-hidden="true" />{r.holdUntil ? `Tuyo, ${formatLeft(secondsUntil(r.holdUntil, now))}` : "Apartado"}</span>
              </span>
              <Icon name="chev" />
            </Link>
          </li>
        ))}
        {closed.map(row)}
      </ul>
    </>
  );
}

export function Component() {
  const user = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const seg: Seg = params.get("ver") === "aparte" ? "aparte" : "vendo";
  const conversations = useConversations();
  const unreadAs = (role: Conversation["role"]) =>
    (conversations.data?.items ?? []).filter((c) => c.role === role).reduce((n, c) => n + c.unread, 0);
  const [error, setError] = useState<string | null>(null);
  const nav = location.state as { saved?: string; queued?: boolean; note?: string } | null;
  const headRef = useRef<HTMLHeadingElement>(null);

  return (
    <div className="pg mi">
      <title>Lo mío · 2V</title>
      <h1 tabIndex={-1} ref={headRef}>Lo mío</h1>
      <SegTabs seg={seg} unread={{ vendo: unreadAs("seller"), aparte: unreadAs("buyer") }} />

      {nav?.saved ? <p className="hint" role="status">Guardamos «{nav.saved}».</p> : null}
      {nav?.queued ? <p className="hint" role="status">Guardado. Se enviará cuando vuelva la conexión.</p> : null}
      {nav?.note ? <p className="hint" role="status">{nav.note}</p> : null}
      <PendingSections />
      {error ? <p className="oops" role="alert">{error}</p> : null}

      {seg === "vendo" ? <SellingList onError={setError} /> : <HeldList />}

      <section className="account" aria-labelledby="account-title">
        <h2 id="account-title" className="visually-hidden">Cuenta</h2>
        <p className="who">Entraste como {user?.displayName}.</p>
        <InstallEntry className="btn btn--q" />
        <button
          type="button"
          className="btn btn--q"
          onClick={() => {
            session.clear();
            clearSessionCache(queryClient);
            void navigate("/");
          }}
        >
          Cerrar sesión
        </button>
      </section>
    </div>
  );
}
