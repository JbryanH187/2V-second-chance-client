import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { DehydrateOptions, Query } from "@tanstack/react-query";
import { LISTING_KEY, type ListingVars } from "./listing-queue";
import { idbStorage } from "./storage";

export const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CACHE_KEY = "relevo.query-cache";
const QUEUE_KEY = "relevo.offline-queue";
/** Bump only if the shape of a queued entry changes: a queue is user data and must survive ordinary releases. */
const QUEUE_BUSTER = "queue-v1";

/** Public, shareable reads. Auth (`["auth"]`) and everything private (`["me", …]`) are never written to disk. */
const PERSISTED_ROOTS = new Set(["items", "facets"]);

/**
 * A detail fetched with a session can be the seller's own draft/paused listing, or carry who reserved it.
 * Those are private: only what an anonymous visitor could also see may reach IndexedDB.
 */
function isPrivateDetail(query: Query): boolean {
  if (query.queryKey[1] !== "detail") return false;
  const data = query.state.data as
    | { status?: string; reservedBy?: unknown; reservedByMe?: boolean; conversationId?: unknown; holdUntil?: unknown }
    | undefined;
  if (!data) return false;
  // A conversation id or a hold deadline exist only for the two people of that reservation: never on disk.
  return (
    data.status === "draft" || data.status === "paused" || !!data.reservedBy || data.reservedByMe === true ||
    !!data.conversationId || !!data.holdUntil
  );
}

/** Search pages, facets and public item details (published, or reserved/sold by someone else) are persisted. */
export function shouldPersistQuery(query: Query): boolean {
  return query.state.status === "success" && PERSISTED_ROOTS.has(String(query.queryKey[0])) && !isPrivateDetail(query);
}

const cacheDehydrate: DehydrateOptions = {
  shouldDehydrateQuery: shouldPersistQuery,
  shouldDehydrateMutation: () => false,
};

const queueDehydrate: DehydrateOptions = {
  shouldDehydrateQuery: () => false,
  shouldDehydrateMutation: (mutation) =>
    mutation.options.mutationKey?.[0] === LISTING_KEY[0] &&
    mutation.state.status === "pending" &&
    (mutation.state.variables as ListingVars | undefined)?.background === true,
};

export interface PersistenceOptions {
  /** Default: the app version baked in by Vite. A new release drops the read cache, never the queue. */
  buster?: string;
  throttleTime?: number;
}

/** Two independent stores in the same IndexedDB: a 24 h read cache and a long-lived queue of unsent listings. */
export function createPersistence(options: PersistenceOptions = {}) {
  return {
    cache: {
      persister: createAsyncStoragePersister({ storage: idbStorage, key: CACHE_KEY, throttleTime: options.throttleTime ?? 1000 }),
      maxAge: CACHE_MAX_AGE_MS,
      buster: options.buster ?? __APP_VERSION__,
      dehydrateOptions: cacheDehydrate,
    },
    queue: {
      persister: createAsyncStoragePersister({ storage: idbStorage, key: QUEUE_KEY, throttleTime: 0 }),
      maxAge: Number.POSITIVE_INFINITY,
      buster: QUEUE_BUSTER,
      dehydrateOptions: queueDehydrate,
    },
  };
}

export type Persistence = ReturnType<typeof createPersistence>;
