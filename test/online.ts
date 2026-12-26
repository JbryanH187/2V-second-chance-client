import { act } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";

/** navigator.onLine is a getter; tests flip it and fire the same events the browser does. */
let online = true;
Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });

/** fire: false changes the state without the browser event (a page that starts offline: nothing was listening yet). */
export function setOnline(next: boolean, options: { fire?: boolean } = {}): void {
  online = next;
  if (options.fire === false) {
    onlineManager.setOnline(next);
    return;
  }
  act(() => {
    window.dispatchEvent(new Event(next ? "online" : "offline"));
  });
}

export function resetOnline(): void {
  online = true;
  onlineManager.setOnline(true);
}
