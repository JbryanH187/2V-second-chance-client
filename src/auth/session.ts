import { useSyncExternalStore } from "react";
import type { AuthUser } from "../api/types";

// The token lives in memory (module state) and is mirrored to sessionStorage so a reload keeps the
// session for the tab. It is never written to localStorage: closing the tab ends the session.

const STORAGE_KEY = "relevo.session";

export interface Session {
  token: string;
  user: AuthUser;
}

type Listener = () => void;

function jwtExpiry(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

function load(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.token || !parsed.user?.id) return null;
    const exp = jwtExpiry(parsed.token);
    if (exp !== null && exp <= Date.now()) {
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

let current: Session | null = load();
const listeners = new Set<Listener>();
const expiredListeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

export const session = {
  get: (): Session | null => current,
  getToken: (): string | null => current?.token ?? null,
  set(next: Session): void {
    current = next;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: the in-memory session still works */
    }
    emit();
  },
  /** Explicit logout, or a 401 from the API (`expired: true`), which also sends the user to /entrar. */
  clear(options: { expired?: boolean } = {}): void {
    const had = current !== null;
    current = null;
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    emit();
    if (options.expired && had) for (const l of expiredListeners) l();
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  onExpired(l: Listener): () => void {
    expiredListeners.add(l);
    return () => expiredListeners.delete(l);
  },
  /** Re-reads sessionStorage. Tests use it to start from a known state. */
  reload(): void {
    current = load();
    emit();
  },
};

export function useSession(): Session | null {
  return useSyncExternalStore(session.subscribe, session.get, session.get);
}

export function useUser(): AuthUser | null {
  return useSession()?.user ?? null;
}

/** Only same-site relative paths: blocks open redirects through ?next=https://evil. */
export function safeNext(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  return raw;
}
