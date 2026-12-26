import { Link, useViewTransitionState } from "react-router";
import type { ItemCard } from "../api/types";
import { displayName, formatPrice } from "../lib/format";
import { Shot } from "./Shot";
import "../styles/grid.css";

/** One item in a grid: picture without edge, name, price. */
export function ItemLink({ item }: { item: ItemCard }) {
  const to = `/articulo/${item.id}`;
  const morphing = useViewTransitionState(to);
  const name = displayName(item.title);
  return (
    <li>
      <Link to={to} viewTransition>
        <Shot path={item.imagePath} alt="" name={name} transitionName={morphing ? "cosa" : undefined} />
        <span className="n">{name}</span>
        <span className="m">
          {formatPrice(item.priceCents)}
          {item.originalPriceCents && item.originalPriceCents > item.priceCents ? (
            <s>
              <span className="visually-hidden">Antes </span>
              {formatPrice(item.originalPriceCents)}
            </s>
          ) : null}
        </span>
      </Link>
    </li>
  );
}
