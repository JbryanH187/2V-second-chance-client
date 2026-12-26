import { useCallback, useState } from "react";
import { Link } from "react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { brandsQuery, searchQuery } from "../api/queries";
import { ApiError } from "../api/client";
import { FiltersForm } from "../components/catalog/FiltersForm";
import { SearchField } from "../components/catalog/SearchField";
import { Icon } from "../components/Icon";
import { ItemLink } from "../components/ItemLink";
import { Sheet } from "../components/Sheet";
import { useSearchState } from "../hooks/use-search-state";
import { CATEGORY_LABEL, SORT_LABEL, SORTS, type Sort } from "../lib/domain";
import { formatCount } from "../lib/format";
import { CATEGORY_ORDER, KNOWN_NAMES } from "../lib/known";
import { EMPTY_SEARCH, countActiveFilters, effectiveSort } from "../lib/search-params";
import "../styles/search.css";

const lower = (s: string) => s.toLowerCase();
const articles = (n: number) => `${formatCount(n)} ${n === 1 ? "artículo" : "artículos"}`;

export function Component() {
  const [state, update] = useSearchState();
  const [sheetOpen, setSheetOpen] = useState(false);
  const filterCount = countActiveFilters(state);
  const browsing = !!state.q || !!state.category || filterCount > 0;

  const query = useInfiniteQuery({ ...searchQuery(state), enabled: browsing });
  const brands = useQuery({ ...brandsQuery(state.category), enabled: sheetOpen });

  const pages = query.data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const first = pages[0];
  const last = pages[pages.length - 1];
  const total = last?.total ?? 0;
  // While new filters are on their way the previous results stay on screen: their count is not the new one.
  const counting = query.isFetching && !query.isFetchingNextPage;
  const loading = browsing && query.isPending;
  const failed = query.isError && items.length === 0;
  const category = state.category;

  const commitQuery = useCallback((q: string) => update({ q }), [update]);
  const clearFilters = () => update({ ...EMPTY_SEARCH, q: state.q, sort: state.sort, category: state.category });
  const wipe = () => update({ ...EMPTY_SEARCH, category: state.category });

  const names = first?.suggestions ?? [];
  const dym = first?.didYouMean ?? null;
  const others = names.filter((n) => !dym || lower(n) !== lower(dym.query));
  const settled = browsing && !loading && !failed;
  const known = category ? KNOWN_NAMES[category] : undefined;
  const heading = category ? CATEGORY_LABEL[category] : "Buscar";

  const nameButtons = (list: string[]) =>
    list.map((n) => (
      <button key={n} type="button" onClick={() => update({ q: n })}>{n}</button>
    ));

  return (
    <div className="pg">
      <title>{`${heading} · 2V`}</title>
      <h1 tabIndex={-1}>{heading}</h1>
      <SearchField value={state.q} label={category ? `Buscar en ${CATEGORY_LABEL[category]}` : "Buscar en 2V"} onCommit={commitQuery} />

      {!browsing ? (
        <ul className="cats">
          {CATEGORY_ORDER.map((c) => (
            <li key={c}>
              <Link to={`/buscar?category=${c}`}>
                {CATEGORY_LABEL[c]}
                <Icon name="chev" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className={query.isFetching && !query.isFetchingNextPage && items.length > 0 ? "wait" : undefined}>
          {known ? (
            <div className="known" role="group" aria-label="Lo más conocido">
              {known.map((n) => (
                <button key={n} type="button" aria-pressed={lower(state.q) === lower(n)} onClick={() => update({ q: n })}>
                  {n}
                </button>
              ))}
            </div>
          ) : null}

          {settled && dym ? (
            <div className="dym" role="status">
              <p className="voz">Quizá quisiste decir {dym.query}</p>
              {others.length ? <div>{nameButtons(others)}</div> : null}
            </div>
          ) : null}

          {settled && !dym && (items.length === 0 || names.length > 0) ? (
            <div className="dym" role="status">
              <p className="voz">{state.q ? `No tenemos “${state.q}”.` : "Nada con esos filtros."}</p>
              {names.length ? (
                <>
                  <p className="alt">Lo más parecido que hay:</p>
                  <div>{nameButtons(names)}</div>
                </>
              ) : (
                <button type="button" className="alt" onClick={wipe}>
                  {!state.q ? "Quitar filtros" : category ? "Borrar y ver todo" : "Borrar y ver las categorías"}
                </button>
              )}
            </div>
          ) : null}

          {loading ? (
            <ul className="grid" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i}><div className="sk" /></li>
              ))}
            </ul>
          ) : null}

          {failed ? (
            <div className="none" role="alert">
              <p>
                {query.error instanceof ApiError && query.error.isNetwork
                  ? "No pudimos buscar. Revisa tu conexión y prueba otra vez."
                  : "Algo salió mal de nuestro lado. Inténtalo de nuevo."}
              </p>
              <button type="button" className="btn" onClick={() => void query.refetch()}>Reintentar</button>
            </div>
          ) : null}

          {items.length > 0 ? (
            <>
              <div className="line">
                <span role="status">{counting ? "Buscando…" : articles(total)}</span>
                <button type="button" onClick={() => setSheetOpen(true)}>
                  Filtrar{filterCount > 0 ? ` (${filterCount})` : ""}
                </button>
              </div>
              <ul className="grid">
                {items.map((item) => (
                  <ItemLink key={item.id} item={item} />
                ))}
              </ul>
              {query.hasNextPage ? (
                <button type="button" className="more" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                  {query.isFetchingNextPage ? "Cargando…" : query.isFetchNextPageError ? "No cargó. Tocar para reintentar" : "Ver más"}
                </button>
              ) : null}
            </>
          ) : settled && filterCount > 0 && items.length === 0 ? (
            <div className="line">
              <span />
              <button type="button" onClick={() => setSheetOpen(true)}>Filtrar ({filterCount})</button>
            </div>
          ) : null}
        </div>
      )}

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Filtrar" className="sheet--filters">
        <div className="filters">
          <div className="field">
            <label className="field__label" htmlFor="sort">Ordenar por</label>
            <select id="sort" className="fi" value={effectiveSort(state)} onChange={(e) => update({ sort: e.target.value as Sort })}>
              {SORTS.filter((s) => s !== "relevance" || state.q).map((s) => (
                <option key={s} value={s}>{SORT_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <FiltersForm state={state} update={update} facets={last?.facets} brands={brands.data?.brands ?? []} idPrefix="sheet" />
        </div>
        <div className="sheet__foot">
          <button type="button" className="btn" onClick={() => setSheetOpen(false)}>
            {counting ? "Ver artículos" : `Ver ${articles(total)}`}
          </button>
          {filterCount > 0 ? (
            <button type="button" className="btn btn--q" onClick={clearFilters}>Limpiar filtros</button>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}
