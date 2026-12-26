import { useMemo, useSyncExternalStore } from "react";
import { ApiError } from "../api/client";
import type { ListingVars } from "./listing-queue";
import { onOfflineReset, readStored, writeStored } from "./storage";

/**
 * A queued create/edit the server refused when it was finally sent. Server wins: nothing is retried
 * automatically and nothing is dropped silently. The user opens the listing again or discards the entry.
 */
export interface Problem {
  id: string;
  userId: string;
  kind: ListingVars["kind"];
  itemId: string | null;
  title: string;
  status: number;
  code: string;
  message: string;
  /** "Abrir anuncio" only makes sense when the listing still exists and the user can reload its current version. */
  canOpen: boolean;
  failedAt: number;
}

const KEY = "relevo.problems";

let list: Problem[] = [];
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

function persist(): void {
  const snapshot = JSON.stringify(list);
  writes = writes.then(() => writeStored(KEY, snapshot)).catch(() => undefined);
}

export const problems = {
  get: (): readonly Problem[] => list,
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  add(problem: Problem): void {
    list = [...list.filter((p) => p.id !== problem.id), problem];
    persist();
    emit();
  },
  remove(id: string): void {
    list = list.filter((p) => p.id !== id);
    persist();
    emit();
  },
  /** Reads what a previous session left on disk (keeps anything added meanwhile). */
  async load(): Promise<void> {
    await writes;
    try {
      const raw = await readStored(KEY);
      const stored = raw ? (JSON.parse(raw) as Problem[]) : [];
      const known = new Set(list.map((p) => p.id));
      list = [...stored.filter((p) => !known.has(p.id)), ...list];
    } catch {
      /* unreadable entry: keep what is in memory */
    }
    emit();
  },
  reset(): void {
    list = [];
    writes = Promise.resolve();
    emit();
  },
};

onOfflineReset(() => problems.reset());

export function useProblems(userId: string | undefined): Problem[] {
  const all = useSyncExternalStore(problems.subscribe, problems.get, problems.get);
  return useMemo(() => all.filter((p) => p.userId === userId), [all, userId]);
}

/** The Spanish explanation shown next to a refused entry. The server's message is the reason; the copy says what it means. */
export function describeFailure(vars: ListingVars, error: unknown): { message: string; canOpen: boolean; status: number; code: string } {
  const status = error instanceof ApiError ? error.status : 0;
  const code = error instanceof ApiError ? error.code : "unknown";
  if (status === 409 && code === "version_conflict") {
    return {
      status, code, canOpen: true,
      message: "Alguien editó este anuncio antes de que se enviara tu cambio. Se quedó la versión del servidor: ábrelo y vuelve a aplicar tu cambio.",
    };
  }
  if (status === 409 && code === "invalid_state") {
    return { status, code, canOpen: false, message: "El anuncio cambió de estado (por ejemplo, alguien lo apartó) y ya no se puede editar." };
  }
  if (status === 403) {
    return {
      status, code, canOpen: false,
      message: vars.kind === "edit" ? "Ya no tienes permiso para modificar este anuncio." : "Ya no tienes permiso para publicar este anuncio.",
    };
  }
  if (status === 404) {
    return { status, code, canOpen: false, message: "Este anuncio ya no existe." };
  }
  if (status === 400) {
    return { status, code, canOpen: false, message: "El servidor no aceptó los datos de este anuncio. Descártalo y vuelve a capturarlo." };
  }
  return {
    status, code, canOpen: false,
    message: `El servidor rechazó este envío (código ${status || code}). Descártalo y vuelve a intentarlo.`,
  };
}
