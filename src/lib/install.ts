import { useSyncExternalStore } from "react";

/** Chrome's own event: the page may keep it and open the install dialog later, from a tap. Safari has no such thing. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "unavailable" | "ready" | "installing" | "installed";

let offered: InstallPromptEvent | null = null;
let state: InstallState = "unavailable";
const listeners = new Set<() => void>();
function set(next: InstallState): void {
  state = next;
  listeners.forEach((l) => l());
}

/** Called once at start-up: the event comes early, long before the install screen is on. */
export function watchInstall(): void {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // no banner of its own: the button decides when
    offered = e as InstallPromptEvent;
    set("ready");
  });
  window.addEventListener("appinstalled", () => {
    offered = null;
    set("installed");
  });
}

/** Opens the system dialog. Each event works once; after a "no", Chrome may offer a new one. */
export async function install(): Promise<void> {
  const event = offered;
  if (!event) return;
  offered = null;
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    // "appinstalled" may already have arrived, and a new offer too.
    if (state === "ready" && !offered) set(outcome === "accepted" ? "installing" : "unavailable");
  } catch {
    if (!offered) set("unavailable");
  }
}

export function useInstall(): InstallState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const isAndroid = (): boolean => /Android/i.test(navigator.userAgent);
/** Chrome itself, not another browser or an in-app view built on it. */
export const isChrome = (): boolean =>
  /Chrome\/\d/.test(navigator.userAgent) && !/; wv\)|SamsungBrowser|EdgA|OPR\/|Brave|DuckDuckGo|YaBrowser/.test(navigator.userAgent);
