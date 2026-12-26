/**
 * Opened from the home screen. The flags alone are not enough on iOS: a page opened inside ANOTHER home-screen app
 * (its built-in browser, with its own bars) also reports standalone. There the page is clearly shorter than the
 * screen; a real home-screen app only gives up the status bar.
 */
export function isStandalone(): boolean {
  const ios = (navigator as Navigator & { standalone?: boolean }).standalone;
  const flagged = window.matchMedia?.("(display-mode: standalone)").matches === true || ios === true;
  if (!flagged || ios === undefined) return flagged;
  const sides = [window.screen.width, window.screen.height];
  const full = window.innerHeight > window.innerWidth ? Math.max(...sides) : Math.min(...sides);
  return window.innerHeight >= full - 80;
}
