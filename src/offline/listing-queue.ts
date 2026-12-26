import { useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { createItem, updateItem } from "../api/items";
import type { ItemDetail } from "../api/types";
import { session } from "../auth/session";
import { describeFailure, problems } from "./problems";

// The offline queue for create/edit listing (D9). Plain TanStack Query mutations:
//  - `mutationKey` + `setMutationDefaults` give a restored mutation its function again after a reload;
//  - `networkMode: "online"` pauses it while offline, and the persister writes the paused ones to IndexedDB;
//  - the Idempotency-Key (and, for edits, the If-Match version) travel inside the variables, so the retry
//    after a reload sends exactly what the user submitted.

export const LISTING_KEY = ["listing"] as const;
export const LISTING_CREATE_KEY = ["listing", "create"] as const;
export const LISTING_EDIT_KEY = ["listing", "edit"] as const;

interface ListingBase {
  userId: string;
  /** Generated when the form was submitted; the same one is sent on every attempt. */
  idempotencyKey: string;
  payload: Record<string, unknown>;
  title: string;
  /**
   * true: queued while offline (or restored from disk). Those survive reloads, wait out 5xx/network
   * errors and report refusals to "Pendientes con problema". false: the form is awaiting the answer
   * and shows any error itself.
   */
  background: boolean;
  queuedAt: number;
}

export type ListingVars =
  | (ListingBase & { kind: "create" })
  | (ListingBase & { kind: "edit"; itemId: string; version: number });

// ---- which queued entries are on the wire right now ("Enviando…" vs "En espera") ----

let sendingKeys: ReadonlySet<string> = new Set();
const sendingListeners = new Set<() => void>();

function setSending(key: string, on: boolean): void {
  const next = new Set(sendingKeys);
  if (on) next.add(key);
  else next.delete(key);
  sendingKeys = next;
  for (const l of sendingListeners) l();
}

export function useSendingKeys(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      sendingListeners.add(l);
      return () => sendingListeners.delete(l);
    },
    () => sendingKeys,
    () => sendingKeys,
  );
}

// ---- waiting for a reason to try again (reconnect, back on screen, login) ----

const waiters = new WeakMap<QueryClient, Set<() => void>>();

function waitForRetrigger(client: QueryClient): Promise<void> {
  return new Promise((resolve) => {
    const set = waiters.get(client) ?? new Set();
    set.add(resolve);
    waiters.set(client, set);
  });
}

function flushWaiters(client: QueryClient): void {
  const set = waiters.get(client);
  if (!set) return;
  waiters.delete(client);
  for (const resolve of set) resolve();
}

/** After a 429: wakes the waiting entries once Retry-After has passed (a bounded wait, never a hot loop). */
function retryLater(client: QueryClient, seconds: number | null): void {
  const ms = Math.min(Math.max(seconds ?? 30, 1), 300) * 1000;
  setTimeout(() => resumeQueue(client), ms);
}

/** 5xx, network, timeouts and an expired token say nothing about the data: keep it and try again later. */
function isRetryable(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return (
    err.status === 0 || err.status >= 500 || err.status === 401 || err.status === 408 || err.status === 429 ||
    (err.status === 409 && err.code === "idempotency_in_progress")
  );
}

const send = (vars: ListingVars): Promise<ItemDetail> =>
  vars.kind === "create"
    ? createItem(vars.payload, vars.idempotencyKey)
    : updateItem(vars.itemId, vars.payload, vars.version, vars.idempotencyKey);

async function run(client: QueryClient, vars: ListingVars): Promise<ItemDetail> {
  if (!vars.background) return send(vars);
  for (;;) {
    const current = session.get();
    // No session, or somebody else signed in: it stays queued until its owner is back.
    if (!current || current.user.id !== vars.userId) {
      await waitForRetrigger(client);
      continue;
    }
    setSending(vars.idempotencyKey, true);
    try {
      return await send(vars);
    } catch (err) {
      if (!isRetryable(err)) throw err;
      // Too many requests is a pace, not an answer about the data: try again when the server says it is time.
      if (err instanceof ApiError && err.isThrottled) retryLater(client, err.retryAfter);
    } finally {
      setSending(vars.idempotencyKey, false);
    }
    await waitForRetrigger(client);
  }
}

/** Gives create/edit their mutation function, retry rules and bookkeeping. Call before restoring a persisted queue. */
export function registerListingMutations(client: QueryClient): void {
  const defaults = {
    networkMode: "online" as const,
    retry: 0,
    mutationFn: (vars: ListingVars) => run(client, vars),
    onSuccess: () =>
      Promise.all([client.invalidateQueries({ queryKey: ["items"] }), client.invalidateQueries({ queryKey: ["me"] })]),
    onError: (error: Error, vars: ListingVars) => {
      if (!vars.background) return; // the form that submitted it reports the error
      const failure = describeFailure(vars, error);
      problems.add({
        id: vars.idempotencyKey,
        userId: vars.userId,
        kind: vars.kind,
        itemId: vars.kind === "edit" ? vars.itemId : null,
        title: vars.title,
        status: failure.status,
        code: failure.code,
        message: failure.message,
        canOpen: failure.canOpen && vars.kind === "edit",
        failedAt: Date.now(),
      });
    },
  };
  client.setMutationDefaults<ItemDetail, Error, ListingVars>(LISTING_CREATE_KEY, defaults);
  client.setMutationDefaults<ItemDetail, Error, ListingVars>(LISTING_EDIT_KEY, defaults);
}

/**
 * Called after the queue is restored and on every reason to retry (reconnect, tab visible, login).
 * Paused entries go through TanStack's own `resumePausedMutations()`; `continue()` also covers the ones
 * restored from disk that were waiting out a server error when the page closed.
 */
export function resumeQueue(client: QueryClient): void {
  flushWaiters(client);
  void client.resumePausedMutations();
  for (const mutation of client.getMutationCache().findAll({ mutationKey: LISTING_KEY, status: "pending" })) {
    mutation.continue().catch(() => undefined);
  }
}
