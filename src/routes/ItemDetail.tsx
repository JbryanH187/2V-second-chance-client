import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useViewTransitionState } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { cancelReservation, reserveItem, sellItem } from "../api/items";
import { itemQuery, queryKeys } from "../api/queries";
import type { ItemDetail } from "../api/types";
import { useUser } from "../auth/session";
import { Shot } from "../components/Shot";
import { useConversations } from "../hooks/use-conversations";
import { useNow } from "../hooks/use-now";
import { useOnline } from "../hooks/use-online";
import { prefersReducedMotion } from "../hooks/use-reduced-motion";
import {
  COLOR_FAMILY_LABEL, CONDITION_LABEL, FIT_LABEL, OCCASION_LABEL, SLEEVE_LABEL, STATUS_LABEL, TECH_LABEL, label,
} from "../lib/domain";
import { displayName, formatPrice } from "../lib/format";
import { hasPhoto } from "../lib/image";
import { storyRest } from "../lib/story";
import { formatClock, formatWhen, formatClockTime, secondsUntil } from "../lib/time";
import "../styles/item.css";

export const RESERVED_MESSAGE = "Lo apartaste. Tienes 15 minutos para coordinar con el vendedor.";
export const LOST_RACE_MESSAGE = "Alguien más lo apartó primero";
export const OFFLINE_MESSAGE = "Necesitas conexión para apartar";
export const SELL_OFFLINE_MESSAGE = "Necesitas conexión para marcar como vendido";
export const CANCEL_OFFLINE_MESSAGE = "Necesitas conexión para cancelar el apartado";
export const RESERVATION_GONE_MESSAGE = "El apartado ya no está vigente. Actualizamos el artículo.";
export const HOLD_EXPIRED_MESSAGE = "El apartado venció. El artículo vuelve a estar disponible.";
const HOLD_FALLBACK_SECONDS = 900;
const SURE_RELEASE = "Toca otra vez para liberarlo";

/** The facts that were in the old "Ficha", as rows of the same list as Estado and Se entrega en. */
function factRows(item: ItemDetail): Array<[string, React.ReactNode]> {
  const rows: Array<[string, React.ReactNode]> = [
    ["Estado", label(CONDITION_LABEL, item.condition)],
    ["Se entrega en", item.city],
  ];
  if (item.category === "clothing") {
    if (item.size) rows.push(["Talla", item.size]);
    if (item.fit) rows.push(["Corte", label(FIT_LABEL, item.fit)]);
    if (item.sleeve) rows.push(["Manga", label(SLEEVE_LABEL, item.sleeve).replace("Manga ", "")]);
    if (item.material) rows.push(["Material", item.material]);
    if (item.color) {
      rows.push(["Color", item.colorFamily ? `${item.color} · ${label(COLOR_FAMILY_LABEL, item.colorFamily)}` : item.color]);
    }
    if (item.occasion) rows.push(["Ocasión", label(OCCASION_LABEL, item.occasion)]);
    if (item.techFeatures?.length) rows.push(["Tecnología", item.techFeatures.map((t) => label(TECH_LABEL, t)).join(", ")]);
  } else {
    rows.push(["Marca", item.brand], ["Modelo", item.model]);
    if (item.color) rows.push(["Color", item.color]);
    if (item.material) rows.push(["Material", item.material]);
  }
  return rows;
}

/** The authored scene: the lit stroke of the V crosses the picture and the thing wakes up behind it. */
function Wake({ onDone }: { onDone: () => void }) {
  return (
    <span className="wake" aria-hidden="true">
      <i />
      <b onAnimationEnd={onDone} />
    </span>
  );
}

function HoldPanel({ item, fresh, onRelease, onExpired, busy }: { item: ItemDetail; fresh: boolean; onRelease: () => void; onExpired: () => void; busy: boolean }) {
  const now = useNow();
  const queryClient = useQueryClient();
  const [sure, setSure] = useState(false);
  const conversations = useConversations();
  const talk = conversations.data?.items.find((c) => c.id === item.conversationId);
  const deal = talk?.meeting?.status === "accepted" ? talk.meeting : null;
  const chat = useRef<HTMLAnchorElement>(null);
  const left = item.holdUntil ? secondsUntil(item.holdUntil, now) : null;
  const total = item.holdUntil && item.reservedAt ? Math.max(1, (Date.parse(item.holdUntil) - Date.parse(item.reservedAt)) / 1000) : HOLD_FALLBACK_SECONDS;
  const expired = left === 0;

  // The deadline arrived: ask the server (it republishes the item) instead of trusting the clock.
  useEffect(() => {
    if (!expired) return;
    onExpired();
    void queryClient.invalidateQueries({ queryKey: ["items"] });
  }, [expired, queryClient]); // eslint-disable-line react-hooks/exhaustive-deps

  // After the scene: the chat button takes the focus and slides into view.
  useEffect(() => {
    if (!fresh) return;
    const calm = prefersReducedMotion();
    chat.current?.focus({ preventScroll: true });
    const id = setTimeout(() => chat.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }), calm ? 0 : 1000);
    return () => clearTimeout(id);
  }, [fresh]);

  return (
    <>
      <div className={`held${fresh ? " new" : ""}`}>
        <p className="run">
          <span>De quien lo tuvo</span>
          <b>A ti</b>
        </p>
        <div className="lane" aria-hidden="true">
          <i style={{ "--left": left == null ? 1 : Math.min(1, left / total) } as React.CSSProperties} />
        </div>
        <p className="yours">
          {deal ? (
            <strong>Se ven {formatWhen(deal.at, now)}</strong>
          ) : (
            <>
              <strong>Es tuyo</strong>
              {left != null ? <span className="t" aria-hidden="true">{formatClock(left)}</span> : null}
            </>
          )}
        </p>
        {item.holdUntil ? <p className="visually-hidden">Apartado hasta las {formatClockTime(item.holdUntil)}.</p> : null}
      </div>
      {item.conversationId ? (
        <Link ref={chat} className="btn btn--c" to={`/chat/${item.conversationId}`}>Escribirle a quien lo vende</Link>
      ) : null}
      <button
        type="button"
        className="btn btn--q"
        disabled={busy}
        onClick={() => {
          if (!sure) setSure(true);
          else onRelease();
        }}
      >
        {sure ? SURE_RELEASE : "Liberar apartado"}
      </button>
    </>
  );
}

function ReservePanel({ item, onWake }: { item: ItemDetail; onWake: () => void }) {
  const user = useUser();
  const online = useOnline();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const now = useNow(item.status === "reserved");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string; quiet?: boolean } | null>(null);
  const [fresh, setFresh] = useState(false);
  const [sureSale, setSureSale] = useState(false);
  const key = queryKeys.item(item.id, user?.id ?? null);

  // The detail key lives under ["items"], so one invalidation refreshes the item and any cached search pages.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["items"] });
  const refreshMine = () => queryClient.invalidateQueries({ queryKey: ["me"] });

  const reserve = useMutation({
    mutationFn: () => reserveItem(item.id),
    onSuccess: (res) => {
      // The server says it is ours; do not depend on the response carrying reservedByMe.
      queryClient.setQueryData<ItemDetail>(key, (old) =>
        old ? { ...old, ...res, seller: res.seller ?? old.seller, reservedByMe: true } : old,
      );
      setFresh(true);
      onWake();
      setMessage({ kind: "ok", text: RESERVED_MESSAGE, quiet: true });
      void queryClient.invalidateQueries({ queryKey: ["items", "search"] });
      void refreshMine();
    },
    onError: async (err) => {
      if (err instanceof ApiError && err.status === 409) {
        // Someone else won (or it was sold): refresh the item so the page shows the truth.
        await refresh();
        setMessage({ kind: "error", text: LOST_RACE_MESSAGE });
      } else if (err instanceof ApiError && err.status === 403) {
        await refresh();
        setMessage({ kind: "error", text: "Es tu anuncio: no puedes apartarlo." });
      } else if (err instanceof ApiError && err.isNetwork) {
        setMessage({ kind: "error", text: OFFLINE_MESSAGE + "." });
      } else if (err instanceof ApiError && err.status === 404) {
        setMessage({ kind: "error", text: "Este artículo ya no está disponible." });
      } else if (!(err instanceof ApiError && err.status === 401)) {
        setMessage({ kind: "error", text: "No pudimos apartarlo. Inténtalo de nuevo." });
      }
    },
  });

  const release = useMutation({
    mutationFn: () => cancelReservation(item.id),
    onSuccess: async () => {
      setFresh(false);
      setMessage({ kind: "ok", text: "Liberaste el apartado. El artículo vuelve a estar disponible." });
      await Promise.all([refresh(), refreshMine()]);
    },
    onError: async (err) => {
      if (err instanceof ApiError && err.status === 409) {
        await refresh();
        setMessage({ kind: "error", text: RESERVATION_GONE_MESSAGE });
      } else if (err instanceof ApiError && err.isNetwork) {
        setMessage({ kind: "error", text: CANCEL_OFFLINE_MESSAGE + "." });
      } else if (!(err instanceof ApiError && err.status === 401)) {
        setMessage({ kind: "error", text: "No pudimos cancelar el apartado. Inténtalo de nuevo." });
      }
    },
  });

  // Owner side of a reservation. 409 invalid_transition: the reservation is already gone (expired, or the buyer cancelled).
  const onOwnerError = async (err: unknown, offline: string, fallback: string) => {
    if (err instanceof ApiError && err.status === 409) {
      await refresh();
      setMessage({ kind: "error", text: RESERVATION_GONE_MESSAGE });
    } else if (err instanceof ApiError && err.isNetwork) {
      setMessage({ kind: "error", text: offline + "." });
    } else if (!(err instanceof ApiError && err.status === 401)) {
      setMessage({ kind: "error", text: fallback });
    }
  };

  const sell = useMutation({
    mutationFn: () => sellItem(item.id),
    onSuccess: async () => {
      setSureSale(false);
      setMessage({ kind: "ok", text: "Marcaste el artículo como vendido." });
      await Promise.all([refresh(), refreshMine()]);
    },
    onError: async (err) => {
      setSureSale(false);
      await onOwnerError(err, SELL_OFFLINE_MESSAGE, "No pudimos marcarlo como vendido. Inténtalo de nuevo.");
    },
  });

  const cancelAsOwner = useMutation({
    mutationFn: () => cancelReservation(item.id),
    onSuccess: async () => {
      setMessage({ kind: "ok", text: "Cancelaste el apartado. El artículo vuelve a estar disponible." });
      await Promise.all([refresh(), refreshMine()]);
    },
    onError: (err) => onOwnerError(err, CANCEL_OFFLINE_MESSAGE, "No pudimos cancelar el apartado. Inténtalo de nuevo."),
  });

  const isOwner = !!user && (item.seller?.id === user.id || item.sellerId === user.id);
  const status = item.status;
  const holdSeconds = item.holdUntil ? secondsUntil(item.holdUntil, now) : null;

  // The feedback sits in one fixed place after the status-dependent content, so it is never remounted when
  // the panel switches branches (for example after a 409 refresh turns the item into "reserved").
  let content: React.ReactNode;
  if (isOwner && status === "reserved") {
    const busy = sell.isPending || cancelAsOwner.isPending;
    content = (
      <>
        <p className="state">Es tu anuncio</p>
        <p className="hint">
          {label(STATUS_LABEL, status)}
          {holdSeconds != null ? `, ${formatClock(holdSeconds)}` : ""}
        </p>
        {item.conversationId ? (
          <Link className="btn btn--c" to={`/chat/${item.conversationId}`}>Abrir el chat</Link>
        ) : null}
        <button
          type="button"
          className="btn"
          disabled={!online || busy}
          aria-describedby={!online ? "sell-offline" : undefined}
          onClick={() => {
            setMessage(null);
            if (!sureSale) setSureSale(true);
            else sell.mutate();
          }}
        >
          {sell.isPending ? "Marcando…" : sureSale ? "Toca otra vez para confirmar la venta" : "Marcar como vendido"}
        </button>
        <button type="button" className="btn btn--q" disabled={busy} onClick={() => { setMessage(null); setSureSale(false); cancelAsOwner.mutate(); }}>
          {cancelAsOwner.isPending ? "Cancelando…" : "Cancelar apartado"}
        </button>
        {!online ? <p id="sell-offline" className="note" role="status">{SELL_OFFLINE_MESSAGE}</p> : null}
      </>
    );
  } else if (isOwner && status === "sold") {
    content = (
      <>
        <p className="state">Es tu anuncio</p>
        <p className="hint">Vendido</p>
      </>
    );
  } else if (isOwner) {
    content = (
      <>
        <p className="state">Es tu anuncio</p>
        <Link className="btn btn--c" to={`/mis-anuncios/${item.id}/editar`}>Editar anuncio</Link>
      </>
    );
  } else if (item.reservedByMe && status === "reserved") {
    content = <HoldPanel item={item} fresh={fresh} busy={release.isPending} onExpired={() => setMessage({ kind: "error", text: HOLD_EXPIRED_MESSAGE })} onRelease={() => { setMessage(null); release.mutate(); }} />;
  } else if (status === "reserved" || status === "sold") {
    content = <p className="state">{status === "sold" ? "Vendido" : "Apartado por otra persona"}</p>;
  } else if (status !== "published") {
    content = <p className="state">{label(STATUS_LABEL, status)}</p>;
  } else {
    content = (
      <>
        <button
          type="button"
          className="btn"
          disabled={!online || reserve.isPending}
          aria-describedby={!online ? "reserve-offline" : undefined}
          onClick={() => {
            if (!user) {
              void navigate(`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`);
              return;
            }
            setMessage(null);
            reserve.mutate();
          }}
        >
          {reserve.isPending ? "Apartando…" : "Apartar"}
        </button>
        {!online ? (
          <p id="reserve-offline" className="note" role="status">{OFFLINE_MESSAGE}</p>
        ) : (
          <p className="note">Es tuyo 15 minutos. Se abre un chat para acordar dónde verse.</p>
        )}
      </>
    );
  }

  return (
    <div className="do">
      {content}
      {/* Announced to screen readers; sighted people already see the countdown it describes. */}
      <div className="msg" role="status">
        {message ? <p className={message.quiet ? "visually-hidden" : undefined}>{message.text}</p> : null}
      </div>
    </div>
  );
}

export function Component() {
  const { id = "" } = useParams();
  const user = useUser();
  const query = useQuery(itemQuery(id, user?.id ?? null));
  const item = query.data;
  const morphing = useViewTransitionState(`/articulo/${id}`);
  const [waking, setWaking] = useState(false);

  if (query.isPending) {
    return (
      <div className="pg one" aria-busy="true">
        <h1 className="visually-hidden" tabIndex={-1}>Cargando…</h1>
        <div>
          <span className="sh" />
        </div>
      </div>
    );
  }

  if (query.isError || !item) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="pg pg--narrow" role={notFound ? undefined : "alert"}>
        <h1 tabIndex={-1}>{notFound ? "Este artículo no existe" : "No pudimos cargar el artículo"}</h1>
        <p className="hint" style={{ margin: "0.75rem 0 1.25rem" }}>
          {notFound ? "Puede que ya no esté publicado." : "Revisa tu conexión e inténtalo de nuevo."}
        </p>
        {!notFound ? <button type="button" className="btn" onClick={() => void query.refetch()}>Reintentar</button> : null}
        <Link className="btn btn--q" to="/buscar">Volver a buscar</Link>
      </div>
    );
  }

  const name = displayName(item.title);
  const rest = storyRest(item.description, item.excerpt);
  const credit = item.imageCredit && hasPhoto(item.imagePath) ? `Foto del modelo: ${item.imageCredit}` : null;
  const wake = waking ? <Wake onDone={() => setWaking(false)} /> : null;

  return (
    <div className="pg one">
      <title>{`${name} · 2V`}</title>
      <div>
        <Shot path={item.imagePath} alt={name} name={name} big priority transitionName={morphing ? "cosa" : undefined}>{wake}</Shot>
        <div>
          <p className="voz lead">{item.excerpt ? `“${item.excerpt}”` : ""}</p>
          <h1 tabIndex={-1}>{name}</h1>
          <p className="cost">
            {formatPrice(item.priceCents)}
            {item.originalPriceCents && item.originalPriceCents > item.priceCents ? (
              <>
                {" "}
                <small>nuevo costaba {formatPrice(item.originalPriceCents)}</small>
              </>
            ) : null}
          </p>
          <ReservePanel item={item} onWake={() => setWaking(!prefersReducedMotion())} />
          {rest ? <p className="rest">{rest}</p> : null}
          <dl>
            {factRows(item).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="by">Lo vende {item.seller?.displayName ?? "una persona de 2V"}</p>
          {credit ? <p className="cr">{credit}</p> : null}
        </div>
      </div>
    </div>
  );
}
