import { clear, createStore, del, get, set } from "idb-keyval";
import type { AsyncStorage } from "@tanstack/react-query-persist-client";

// One IndexedDB database for everything the app keeps offline: the read cache, the queued
// create/edit listings and the "Pendientes con problema" list. Values are JSON strings (the persisters
// serialize), so the store never holds anything that is not plain data.
const store = createStore("relevo-offline", "kv");

export const idbStorage: AsyncStorage<string> = {
  getItem: async (key) => (await get<string>(key, store)) ?? null,
  setItem: (key, value) => set(key, value, store),
  removeItem: (key) => del(key, store),
};

export const readStored = (key: string): Promise<string | null> => idbStorage.getItem(key) as Promise<string | null>;
export const writeStored = (key: string, value: string): Promise<void> => set(key, value, store);

const resetHooks = new Set<() => void>();

/** Modules with in-memory mirrors of what is stored register here, so a reset also clears them. */
export function onOfflineReset(hook: () => void): void {
  resetHooks.add(hook);
}

/** Wipes everything stored offline. Used by tests; the app itself never needs it. */
export async function resetOfflineStorage(): Promise<void> {
  for (const hook of resetHooks) hook();
  await clear(store);
}
