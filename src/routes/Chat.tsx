import { useEffect, useId, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { itemQuery } from "../api/queries";
import type { Conversation, Meeting, Message } from "../api/types";
import { useUser } from "../auth/session";
import { Shot } from "../components/Shot";
import { Sheet } from "../components/Sheet";
import { useNow } from "../hooks/use-now";
import { prefersReducedMotion } from "../hooks/use-reduced-motion";
import { useChat } from "../hooks/use-chat";
import { isThrottled, throttledText } from "../lib/throttle";
import { displayName } from "../lib/format";
import { formatClock, formatWhen, quickTimes, secondsUntil, toLocalInput } from "../lib/time";
import "../styles/chat.css";

export const QUICK_ASKS = ["¿Me mandas otra foto?", "¿Aceptas efectivo?"];
export const CLOSED_MESSAGE = "Esta conversación terminó. Ya no se pueden enviar mensajes.";
const MAX_DAYS = 7;

const mapsUrl = (place: string, city: string | null) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(city ? `${place}, ${city}` : place)}`;

/** A proposal as it stands now: the server's word (`meetings`), or the message's own until the next read. */
export function effectiveMeeting(message: Message, meetings: Meeting[]): Meeting | null {
  return meetings.find((m) => m.messageId === message.id) ?? message.meeting;
}

function MeetingCard({ meeting: m, city, closed, onAccept, onAnother, busy, error }: {
  meeting: Meeting;
  city: string | null;
  closed: boolean;
  onAccept: () => void;
  onAnother: () => void;
  busy: boolean;
  error: string | null;
}) {
  const accepted = m.status === "accepted";
  const superseded = m.status === "superseded";
  // Only the OTHER person's open proposal can be answered.
  const answerable = m.status === "proposed" && !m.mine && !closed;
  return (
    <li className="meet">
      {accepted ? <i className="bat" aria-hidden="true" /> : null}
      <strong>{m.place}</strong>
      <span>{formatWhen(m.at)}</span>
      {accepted ? (
        <a href={mapsUrl(m.place, city)} target="_blank" rel="noopener noreferrer">Abrir en Maps</a>
      ) : superseded ? (
        <span>Propuesta reemplazada</span>
      ) : m.mine ? (
        <span>Esperando respuesta</span>
      ) : closed ? (
        <span>Sin respuesta</span>
      ) : null}
      {answerable ? (
        <span className="acts">
          <button type="button" disabled={busy} onClick={onAccept}>{busy ? "Aceptando…" : "Aceptar"}</button>
          <button type="button" disabled={busy} onClick={onAnother}>Proponer otro</button>
        </span>
      ) : null}
      {error ? <span role="alert">{error}</span> : null}
    </li>
  );
}

function ProposeSheet({ open, onClose, city, onPropose }: {
  open: boolean;
  onClose: () => void;
  city: string | null;
  onPropose: (place: string, at: Date, key: string) => Promise<void>;
}) {
  const id = useId();
  const [place, setPlace] = useState("");
  const [choice, setChoice] = useState("0");
  const [custom, setCustom] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useRef<{ fingerprint: string; key: string } | null>(null);
  const quick = open ? quickTimes(new Date()) : [];
  const now = new Date();
  const max = new Date(now.getTime() + MAX_DAYS * 86_400_000);

  const pick = (): Date | null => {
    if (choice === "custom") {
      const d = custom ? new Date(custom) : null;
      return d && !Number.isNaN(d.getTime()) ? d : null;
    }
    return quick[Number(choice)]?.at ?? null;
  };

  const submit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const p = place.trim();
    const at = pick();
    if (p.length < 3) return setError("Escribe el lugar (al menos 3 letras).");
    if (!at) return setError("Elige cuándo.");
    if (at.getTime() <= Date.now()) return setError("Elige una hora que todavía no haya pasado.");
    if (at.getTime() > max.getTime()) return setError("Elige una fecha dentro de los próximos 7 días.");
    setError("");
    setBusy(true);
    // The same place and time keep the same key, so a retry after a failure never proposes twice.
    const fingerprint = `${p}|${at.toISOString()}`;
    if (key.current?.fingerprint !== fingerprint) key.current = { fingerprint, key: crypto.randomUUID() };
    try {
      await onPropose(p, at, key.current.key);
      key.current = null;
      setPlace("");
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setError("Esta conversación ya terminó.");
      else if (isThrottled(err)) setError(throttledText.proposal(err));
      else if (err instanceof ApiError && err.isNetwork) setError("No hay conexión. Prueba otra vez cuando vuelva.");
      else if (err instanceof ApiError && err.status === 400) setError("Revisa el lugar y la hora: la hora debe ser futura y dentro de 7 días.");
      else setError("No pudimos enviar la propuesta. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="¿Dónde y cuándo?">
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label htmlFor={`${id}-w`} style={{ fontWeight: 600 }}>Lugar público{city ? ` en ${city}` : ""}</label>
        <input
          className="fi"
          id={`${id}-w`}
          required
          maxLength={80}
          autoComplete="off"
          name="lugar"
          placeholder="Plaza, café o estación…"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
        />
        <fieldset style={{ marginTop: "1.5rem" }}>
          <legend>Cuándo</legend>
          {quick.map((q, i) => (
            <label key={q.label} className="chk">
              <input type="radio" name="h" value={String(i)} checked={choice === String(i)} onChange={() => setChoice(String(i))} />
              {q.label}
            </label>
          ))}
          <label className="chk">
            <input type="radio" name="h" value="custom" checked={choice === "custom"} onChange={() => setChoice("custom")} />
            Otro día u hora
          </label>
          {choice === "custom" ? (
            <div className="when">
              <label htmlFor={`${id}-d`} className="vh">Fecha y hora</label>
              <input
                className="fi"
                id={`${id}-d`}
                type="datetime-local"
                min={toLocalInput(now)}
                max={toLocalInput(max)}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
              />
            </div>
          ) : null}
        </fieldset>
        <p className="oops" role="alert">{error}</p>
        <button className="btn" disabled={busy}>{busy ? "Enviando…" : "Proponer"}</button>
      </form>
    </Sheet>
  );
}

function Thread({ conversation, city, messages, meetings, outgoing, retry, accept, openPropose }: {
  conversation: Conversation;
  city: string | null;
  messages: Message[];
  meetings: Meeting[];
  outgoing: ReturnType<typeof useChat>["outgoing"];
  retry: (key: string) => void;
  accept: (id: string) => Promise<void>;
  openPropose: () => void;
}) {
  const [accepting, setAccepting] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null);
  const seen = useRef<number | null>(null);
  const closed = !!conversation.closedAt;

  const onAccept = async (id: string) => {
    setAccepting(id);
    setFailed(null);
    try {
      await accept(id);
    } catch (err) {
      const text =
        err instanceof ApiError && err.status === 409
          ? "Esta propuesta ya no está vigente."
          : err instanceof ApiError && err.isNetwork
            ? "No hay conexión. Prueba otra vez cuando vuelva."
            : "No pudimos aceptar. Inténtalo de nuevo.";
      setFailed({ id, text });
    } finally {
      setAccepting(null);
    }
  };

  const start = seen.current;
  useEffect(() => {
    seen.current = messages.length;
  }, [messages.length]);

  return (
    <ol className="msgs" aria-live="polite" aria-label="Mensajes">
      {messages.map((m, i) => {
        const isNew = start != null && i >= start;
        const meeting = m.kind === "meeting" ? effectiveMeeting(m, meetings) : null;
        if (meeting) {
          return (
            <MeetingCard
              key={m.id}
              meeting={meeting}
              city={city}
              closed={closed}
              busy={accepting === m.id}
              error={failed?.id === m.id ? failed.text : null}
              onAccept={() => void onAccept(m.id)}
              onAnother={openPropose}
            />
          );
        }
        return (
          <li key={m.id} className={`${m.mine ? "me" : "them voz"}${isNew ? " in" : ""}`}>{m.body}</li>
        );
      })}
      {outgoing.map((o) => (
        <li key={o.key} className={`me${o.status === "sending" ? " sending" : ""}`}>
          {o.body}
          {o.status === "failed" ? <span className="visually-hidden"> (no se envió)</span> : null}
        </li>
      ))}
      {outgoing.filter((o) => o.status === "failed").map((o) => (
        <li key={`${o.key}-retry`} className="retry" role="alert">
          {o.note ? <span>{o.note} </span> : null}
          <button type="button" onClick={() => retry(o.key)}>No se envió. Tocar para reintentar</button>
        </li>
      ))}
    </ol>
  );
}

/** One room per conversation: another id starts from nothing (messages, cursor, draft). */
export function Component() {
  const { conversationId = "" } = useParams();
  return <Room key={conversationId} conversationId={conversationId} />;
}

function Room({ conversationId }: { conversationId: string }) {
  const chat = useChat(conversationId);
  const { conversation, messages, outgoing, status } = chat;
  const [text, setText] = useState("");
  const [sheet, setSheet] = useState(false);
  const now = useNow(!!conversation?.holdUntil && conversation.meeting?.status !== "accepted");
  const input = useRef<HTMLInputElement>(null);
  // The conversation carries no city: the item's own page does (usually already cached).
  const user = useUser();
  const itemId = conversation?.item.id ?? "";
  const city = useQuery({ ...itemQuery(itemId, user?.id ?? null), enabled: !!itemId }).data?.city ?? null;
  const scrolled = useRef(0);

  const count = messages.length + outgoing.length;
  useEffect(() => {
    if (count > scrolled.current) {
      window.scrollTo({ top: document.body.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    }
    scrolled.current = count;
  }, [count]);

  if (status === "loading") {
    return (
      <div className="pg" aria-busy="true">
        <h1 className="visually-hidden" tabIndex={-1}>Conversación</h1>
      </div>
    );
  }
  if (status === "missing" || !conversation) {
    return (
      <div className="pg pg--narrow" role={status === "error" ? "alert" : undefined}>
        <h1 tabIndex={-1}>{status === "missing" ? "Esta conversación no existe" : "No pudimos abrir la conversación"}</h1>
        <p className="hint" style={{ margin: "0.75rem 0 1.25rem" }}>
          {status === "missing" ? "Puede que no sea tuya o que ya no esté." : "Revisa tu conexión e inténtalo de nuevo."}
        </p>
        <Link className="btn" to="/mis-anuncios?ver=aparte">Ir a Lo mío</Link>
      </div>
    );
  }

  const closed = !!conversation.closedAt;
  const deal = conversation.meeting?.status === "accepted" ? conversation.meeting : null;
  const hasProposal = messages.some((m) => m.kind === "meeting");
  const name = displayName(conversation.item.title);
  const left = conversation.holdUntil ? secondsUntil(conversation.holdUntil, now) : null;
  const hasSaid = messages.some((m) => m.mine && m.kind === "text") || outgoing.length > 0;

  const submit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || closed) return;
    setText("");
    chat.send(body);
    input.current?.focus();
  };

  return (
    <div className="pg">
      <title>{`${name} · Chat · 2V`}</title>
      <div className="talk">
        <Link className="strip" to={`/articulo/${conversation.item.id}`}>
          <Shot mini path={conversation.item.imagePath} alt="" name={name} />
          <span>
            <h1 tabIndex={-1}>{name}</h1>
            <span className="s">
              {closed
                ? `Con ${conversation.counterpart.displayName}, terminó`
                : deal
                  ? `Se ven ${formatWhen(deal.at)}`
                  : left != null
                    ? <>{conversation.role === "buyer" ? "Es tuyo por " : "Apartado por "}<span className="t">{formatClock(left)}</span></>
                    : `Con ${conversation.counterpart.displayName}`}
            </span>
          </span>
        </Link>

        <Thread
          conversation={conversation}
          city={city}
          messages={messages}
          meetings={chat.meetings}
          outgoing={outgoing}
          retry={chat.retry}
          accept={chat.accept}
          openPropose={() => setSheet(true)}
        />

        {closed ? (
          <p className="shut" role="status">{CLOSED_MESSAGE}</p>
        ) : (
          <>
            {conversation.role === "buyer" && !hasSaid && !hasProposal && !deal ? (
              <div className="quick">
                {QUICK_ASKS.map((a) => (
                  <button key={a} type="button" onClick={() => chat.send(a)}>{a}</button>
                ))}
              </div>
            ) : null}
            {!deal ? (
              <button type="button" className="pin" onClick={() => setSheet(true)}>
                <i className="bat" aria-hidden="true" />
                Proponer lugar y hora
              </button>
            ) : null}
            <form className="put" onSubmit={submit}>
              <label className="vh" htmlFor="m">Mensaje</label>
              <input
                ref={input}
                id="m"
                name="mensaje"
                autoComplete="off"
                placeholder="Escribe un mensaje…"
                maxLength={500}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button className="send" disabled={!text.trim()}>Enviar</button>
            </form>
          </>
        )}
      </div>

      <ProposeSheet
        open={sheet}
        onClose={() => setSheet(false)}
        city={city}
        onPropose={(place, at, key) => chat.propose(place, at.toISOString(), key)}
      />
    </div>
  );
}
