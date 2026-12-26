import { isStandalone } from "./standalone";

/**
 * Installed, 2V behaves like an app: the screen does not zoom under the fingers. In a browser tab zooming stays, because
 * there it is how some people read. Three layers, since iOS does not honour all of them in every version: the viewport,
 * `touch-action` (base.css, html.app) and Safari's own pinch event.
 */
export function feelLikeAnApp(): void {
  if (!isStandalone()) return;
  document.documentElement.classList.add("app");
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport) viewport.content += ", maximum-scale=1, user-scalable=no";
  document.addEventListener("gesturestart", (e) => e.preventDefault(), { passive: false });
}
