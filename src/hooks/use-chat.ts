import { useCallback, useEffect, useRef, useState } from "react";
import { acceptMeeting, fetchConversation, proposeMeeting, sendMessage } from "../api/items";
import { ApiError, isAbort } from "../api/client";
import type { Conversation, Meeting, Message } from "../api/types";
import { isThrottled, throttledText } from "../lib/throttle";
import { useOnline } from "./use-online";
import { useVisible } from "./use-visible";

export const CHAT_POLL_MS = 4000;

export interface Outgoing {
  /** Also the Idempotency-Key: a retry sends the very same one, so the server never posts it twice. */
  key: string;
  body: string;
  status: "sending" | "failed";
  /** Why it failed, when the person can do something about it (the API asked to slow down). */
  note?: string;
}

export type ChatStatus = "loading" | "ready" | "missing" | "error";

/** Message ids are bigserial strings: "9" comes before "10", so they are compared as numbers, never as text. */
export function compareIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length; // no leading zeros: more digits, bigger number
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Merges by id (a newer copy wins: accepting a proposal changes a message that was already here), in id order. */
function merge(list: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return list;
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => compareIds(a.id, b.id));
}

/**
 * One conversation: the first read, then incremental reads (`after` the last message on screen) every 4 s,
 * only while the tab is visible and there is a connection. Everything lives in this component's memory: nothing
 * of a conversation is ever written to disk.
 */
export function useChat(conversationId: string) {
  const online = useOnline();
  const visible = useVisible();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [status, setStatus] = useState<ChatStatus>("loading");
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  // The read cursor: the newest id a POLL has returned. It never follows a message I sent myself: the other person's
  // message may have been stored just before mine, and `after=<mine>` would skip it for good.
  const cursor = useRef<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const poll = useCallback(async () => {
    if (inFlight.current) return; // never two reads at once
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const res = await fetchConversation(conversationId, cursor.current, controller.signal);
      for (const m of res.messages) if (cursor.current === null || compareIds(m.id, cursor.current) > 0) cursor.current = m.id;
      setConversation(res.conversation);
      setMessages((prev) => merge(prev, res.messages));
      setMeetings(res.meetings);
      setStatus("ready");
    } catch (err) {
      if (isAbort(err)) return;
      if (err instanceof ApiError && err.status === 404) setStatus("missing");
      else if (!(err instanceof ApiError && err.status === 401)) setStatus((s) => (s === "loading" ? "error" : s));
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [conversationId]);

  const missing = status === "missing";
  const active = visible && online && !missing;
  useEffect(() => {
    if (!active) return;
    void poll();
    const id = setInterval(() => void poll(), CHAT_POLL_MS);
    return () => clearInterval(id);
  }, [active, poll]);

  // Leaving (or StrictMode's remount) aborts the read and frees the slot at once, so the next mount can read.
  useEffect(
    () => () => {
      inFlight.current?.abort();
      inFlight.current = null;
    },
    [],
  );

  const post = useCallback(
    async (key: string, body: string) => {
      setOutgoing((o) => o.map((m) => (m.key === key ? { key: m.key, body: m.body, status: "sending" } : m)));
      try {
        const sent = await sendMessage(conversationId, body, key);
        setMessages((prev) => merge(prev, [sent]));
        setOutgoing((o) => o.filter((m) => m.key !== key));
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === "conversation_closed") {
          setOutgoing((o) => o.filter((m) => m.key !== key));
          void poll();
          return;
        }
        if (err instanceof ApiError && err.status === 401) return;
        // A 429 is not a refusal: the message stays, and the retry sends the same Idempotency-Key like any other.
        const note = isThrottled(err) ? throttledText.message(err) : undefined;
        setOutgoing((o) => o.map((m) => (m.key === key ? { ...m, status: "failed", ...(note ? { note } : {}) } : m)));
      }
    },
    [conversationId, poll],
  );

  const send = useCallback(
    (body: string) => {
      const key = crypto.randomUUID();
      setOutgoing((o) => [...o, { key, body, status: "sending" }]);
      void post(key, body);
    },
    [post],
  );

  const retry = useCallback(
    (key: string) => {
      const m = outgoing.find((x) => x.key === key);
      if (m) void post(key, m.body);
    },
    [outgoing, post],
  );

  /** Throws the ApiError so the sheet can say what happened. */
  const propose = useCallback(
    async (place: string, at: string, key: string) => {
      const sent = await proposeMeeting(conversationId, place, at, key);
      setMessages((prev) => merge(prev, [sent]));
      void poll(); // the conversation now carries the new proposal
    },
    [conversationId, poll],
  );

  const accept = useCallback(
    async (messageId: string) => {
      const done = await acceptMeeting(conversationId, messageId);
      // The answer is the proposal, now accepted: the copy already on screen takes its place.
      setMessages((prev) => merge(prev, [done]));
      const now = done.meeting;
      if (now) {
        setMeetings((all) => [...all.filter((m) => m.messageId !== now.messageId), now]);
        setConversation((c) => (c ? { ...c, meeting: now } : c));
      }
      void poll(); // brings the new holdUntil (the appointment plus two hours)
    },
    [conversationId, poll],
  );

  return { conversation, messages, meetings, outgoing, status, send, retry, propose, accept, polling: active };
}
