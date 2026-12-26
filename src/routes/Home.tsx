import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { prefersReducedMotion } from "../hooks/use-reduced-motion";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { featuredQuery, searchQuery } from "../api/queries";
import type { ItemCard } from "../api/types";
import { ItemLink } from "../components/ItemLink";
import { Shot } from "../components/Shot";
import { displayName, formatPrice } from "../lib/format";
import { roomColor } from "../lib/image";
import { EMPTY_SEARCH } from "../lib/search-params";
import "../styles/home.css";
import { InstallEntry } from "../components/InstallEntry";

const LATEST = { ...EMPTY_SEARCH, sort: "recent" as const };

/** Still for this long, with no finger down: the swipe is over. (Safari only got `scrollend` recently.) */
const SETTLE_MS = 140;

function Hero({ items }: { items: ItemCard[] }) {
  const rail = useRef<HTMLUListElement>(null);
  const rooms = useRef<Array<HTMLElement | null>>([]);
  const track = useRef<HTMLElement>(null);

  // Everything that follows the finger is written straight to the DOM. Rendering here, halfway between two
  // pictures, cut the swipe short in Safari and left the rail stuck in the middle.
  useEffect(() => {
    const r = rail.current;
    if (!r) return;
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let touching = false;

    const paint = () => {
      frame = 0;
      if (!r.clientWidth) return;
      const at = r.scrollLeft / r.clientWidth;
      // The room blends from one picture's colour to the next with the swipe itself.
      rooms.current.forEach((el, n) => el?.style.setProperty("opacity", String(Math.max(0, 1 - Math.abs(at - n)))));
      track.current?.style.setProperty("transform", `translateX(${at * 100}%)`);
    };
    // A safety net under scroll-snap: a rail at rest is never left between two pictures.
    const rest = () => {
      if (touching || !r.clientWidth) return;
      const target = Math.round(r.scrollLeft / r.clientWidth) * r.clientWidth;
      if (Math.abs(r.scrollLeft - target) > 2) r.scrollTo({ left: target, behavior: prefersReducedMotion() ? "auto" : "smooth" });
    };
    const wait = () => {
      clearTimeout(settle);
      settle = setTimeout(rest, SETTLE_MS);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
      wait();
    };
    const down = () => {
      touching = true;
      clearTimeout(settle);
    };
    const up = (e: TouchEvent) => {
      touching = e.touches.length > 0;
      if (!touching) wait();
    };

    paint();
    r.addEventListener("scroll", onScroll, { passive: true });
    r.addEventListener("touchstart", down, { passive: true });
    r.addEventListener("touchend", up, { passive: true });
    r.addEventListener("touchcancel", up, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      r.removeEventListener("scroll", onScroll);
      r.removeEventListener("touchstart", down);
      r.removeEventListener("touchend", up);
      r.removeEventListener("touchcancel", up);
    };
  }, [items]);

  return (
    <section className="hero" aria-label="Piezas destacadas">
      {items.map((it, i) => (
        <span
          key={it.id}
          ref={(el) => { rooms.current[i] = el; }}
          className="room"
          style={{ opacity: i === 0 ? 1 : 0, "--room": roomColor(it.imagePath) } as React.CSSProperties}
          aria-hidden="true"
        />
      ))}
      <h1 tabIndex={-1}>Lo bueno merece otra vida.</h1>
      <ul className="rail" ref={rail}>
        {items.map((it, i) => {
          const name = displayName(it.title);
          return (
            <li key={it.id}>
              <Link to={`/articulo/${it.id}`} viewTransition draggable={false}>
                <Shot path={it.imagePath} alt="" name={name} big priority={i === 0} sizes="100vw" />
                <span className="two">
                  <span>{name}</span>
                  <strong>{formatPrice(it.priceCents)}</strong>
                </span>
                {it.excerpt ? <span className="voz said">“{it.excerpt}”</span> : <span className="said" />}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="track" aria-hidden="true">
        <i ref={track} />
      </div>
    </section>
  );
}

export function Component() {
  const featured = useQuery(featuredQuery());
  const latest = useInfiniteQuery(searchQuery(LATEST));
  const items = featured.data?.items ?? [];
  const arrivals = (latest.data?.pages[0]?.items ?? []).filter((i) => i.imagePath && !i.imagePath.startsWith("placeholder/")).slice(0, 4);

  useEffect(() => {
    document.title = "2V · Second Chance";
  }, []);

  return (
    <div className="pg">
      {items.length > 0 ? (
        <Hero items={items} />
      ) : (
        <section className="hero-plain">
          <h1 tabIndex={-1} className="voz" style={{ fontSize: "2.6rem", lineHeight: 1 }}>Lo bueno merece otra vida.</h1>
        </section>
      )}

      {arrivals.length > 0 ? (
        <section className="sect" aria-labelledby="arrivals">
          <h2 id="arrivals">Acaban de llegar</h2>
          <ul className="grid step-grid">
            {arrivals.map((it) => (
              <ItemLink key={it.id} item={it} />
            ))}
          </ul>
          <Link className="all" to="/buscar">Ver todo</Link>
        </section>
      ) : (
        <Link className="all" to="/buscar">Ver todo</Link>
      )}

      <section className="lema">
        <p className="voz">Todo lo que ves aquí ya vivió algo.</p>
        <p>Quien lo tuvo te lo cuenta antes de que decidas.</p>
        <InstallEntry className="link" />
      </section>
    </div>
  );
}

