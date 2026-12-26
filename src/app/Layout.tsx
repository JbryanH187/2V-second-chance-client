import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { session } from "../auth/session";
import { clearSessionCache } from "../auth/session-cache";
import { Icon, type IconName } from "../components/Icon";
import { Mark } from "../components/Mark";
import { OfflineBanner } from "../offline/OfflineBanner";
import { UpdateToast } from "../offline/UpdateToast";
import { useConversations } from "../hooks/use-conversations";
import { applyTheme, currentTheme, rememberTheme, type Theme } from "../lib/theme";
import { ShellContext } from "./shell";
import "../styles/layout.css";

type TabId = "inicio" | "buscar" | "vender" | "mio";

const TABS: Array<{ id: TabId; to: string; label: string; icon: IconName }> = [
  { id: "inicio", to: "/", label: "Inicio", icon: "home" },
  { id: "buscar", to: "/buscar", label: "Buscar", icon: "search" },
  { id: "vender", to: "/vender", label: "Vender", icon: "plus" },
  { id: "mio", to: "/mis-anuncios", label: "Lo mío", icon: "user" },
];

/** Which tab a path belongs to: an item is reached by searching, a chat or an edit by "Lo mío". */
export function tabFor(pathname: string): TabId | null {
  if (pathname === "/") return "inicio";
  if (pathname.startsWith("/buscar") || pathname.startsWith("/articulo")) return "buscar";
  if (pathname.startsWith("/vender")) return "vender";
  if (["/mis-anuncios", "/mis-apartados", "/cuenta", "/chat"].some((p) => pathname.startsWith(p))) return "mio";
  return null;
}

/** Screens that sit one level inside another: they get the back button. */
function isInner(pathname: string, search: string): boolean {
  return (
    pathname.startsWith("/articulo") ||
    pathname.startsWith("/chat") ||
    pathname === "/instalar" ||
    pathname.endsWith("/editar") ||
    (pathname === "/buscar" && search !== "")
  );
}

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const barRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const [title, setTitle] = useState("");
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const [message, setMessage] = useState("");
  const [back, setBack] = useState<(() => void) | null>(null);
  const focusNext = useRef(false);
  const first = useRef(true);
  const landed = useRef<HTMLElement | null>(null);

  // A 401 anywhere ends the session: drop private cache and go to login, returning here afterwards.
  const here = useRef(location.pathname + location.search);
  here.current = location.pathname + location.search;
  // Layout effect: subscribed as soon as the shell is on screen, so an early 401 is never missed.
  useLayoutEffect(
    () =>
      session.onExpired(() => {
        clearSessionCache(queryClient);
        void navigate(`/entrar?next=${encodeURIComponent(here.current)}`, { replace: true });
      }),
    [navigate, queryClient],
  );

  const home = location.pathname === "/";
  const inner = isInner(location.pathname, location.search);
  const tab = tabFor(location.pathname);

  // Every screen has one <h1>. It moves the focus on arrival, and lends the header its text once it scrolls away.
  const sync = useCallback(() => {
    const h1 = mainRef.current?.querySelector("h1");
    setTitle(h1?.textContent ?? "");
    // The loading heading leaves with the focus on it: the real one takes it over, unless the person moved on.
    const orphan = !!landed.current && !landed.current.isConnected && document.activeElement === document.body;
    if (h1 && (focusNext.current || orphan)) {
      focusNext.current = false;
      landed.current = h1;
      h1.focus({ preventScroll: true });
    }
    const bar = barRef.current;
    if (!bar) return;
    bar.classList.toggle("on", window.scrollY > 4);
    bar.classList.toggle("t", !home && !!h1 && h1.getBoundingClientRect().bottom < bar.offsetHeight);
  }, [home]);

  useEffect(() => {
    if (first.current) first.current = false;
    else focusNext.current = true;
  }, [location.pathname]);

  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const mo = new MutationObserver(sync);
    mo.observe(main, { childList: true, subtree: true, characterData: true });
    window.addEventListener("scroll", sync, { passive: true });
    sync();
    return () => {
      mo.disconnect();
      window.removeEventListener("scroll", sync);
    };
  }, [sync, location.pathname]);

  const goBack = () => {
    if (back) return back();
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) void navigate(-1);
    else void navigate("/");
  };

  const toggleTheme = () => {
    const next: Theme = theme === "noche" ? "dia" : "noche";
    applyTheme(next);
    rememberTheme(next);
    setTheme(next);
  };

  const sayTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((text: string) => {
    clearTimeout(sayTimer.current);
    setMessage(text);
    sayTimer.current = setTimeout(() => setMessage(""), 3200);
  }, []);
  const shell = useMemo(() => ({ setBack: (h: (() => void) | null) => setBack(() => h), say }), [say]);

  const conversations = useConversations();
  const unread = (conversations.data?.items ?? []).reduce((n, c) => n + c.unread, 0);
  const index = TABS.findIndex((t) => t.id === tab);

  return (
    <ShellContext.Provider value={shell}>
      <a className="skip" href="#contenido">Ir al contenido</a>
      <header ref={barRef} className={`bar${home ? " home" : ""}`}>
        {inner || back ? (
          <button type="button" className="back" aria-label="Volver" onClick={goBack}>
            <Icon name="back" />
          </button>
        ) : null}
        <div className="who">
          <Link to="/" className="mark" aria-label="2V Second Chance, inicio" translate="no">
            <Mark />
            <span className="full-name" aria-hidden="true">Second Chance</span>
          </Link>
          <span className="here" aria-hidden="true">{title}</span>
        </div>
        <button
          type="button"
          className="luz"
          aria-label="Cambiar entre noche y día"
          aria-pressed={theme === "dia"}
          onClick={toggleTheme}
        >
          <Icon name="moon" className="ico luna" />
          <Icon name="sun" className="ico sol" />
        </button>
      </header>

      <OfflineBanner />

      <main id="contenido" ref={mainRef} tabIndex={-1}>
        <Outlet />
      </main>

      <nav className="tabs" aria-label="Atajos">
        <i className="ind" aria-hidden="true" style={{ transform: `translateX(${Math.max(index, 0) * 100}%)` }} {...(index < 0 ? { "data-none": "" } : {})} />
        {TABS.map((t) => (
          <Link key={t.id} to={t.to} {...(t.id === tab ? { "aria-current": "page" as const } : {})}>
            <Icon name={t.icon} />
            {t.label}
            {t.id === "mio" && unread > 0 ? <span className="news" aria-label={`, ${unread} sin leer`} /> : null}
          </Link>
        ))}
      </nav>

      <p className="say" role="status">{message}</p>
      <UpdateToast />

      {/* Back from a detail page restores the grid position; filter edits (preventScrollReset) keep it. */}
      {/* Every page typed or opened from a link has the key "default": without its URL, one page would inherit
          the scroll of another. */}
      <ScrollRestoration getKey={(l) => (l.key === "default" ? l.pathname + l.search : l.key)} />
    </ShellContext.Provider>
  );
}
