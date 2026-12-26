export type Theme = "noche" | "dia";

// Same key and colours as the inline script in index.html, which applies the choice before the first paint.
export const THEME_KEY = "relevo.theme";
export const THEME_COLOR: Record<Theme, string> = { noche: "#16100c", dia: "#e9dccb" };

export function currentTheme(): Theme {
  return document.documentElement.dataset.luz === "dia" ? "dia" : "noche";
}

/** Sets the theme on <html> and keeps the browser chrome (theme-color, color-scheme) in step with it. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.luz = theme;
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", THEME_COLOR[theme]);
  document.querySelector("meta[name=color-scheme]")?.setAttribute("content", theme === "dia" ? "light" : "dark");
}

export function rememberTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* storage unavailable: the choice lasts until the page closes */
  }
}
