import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { parseSearch, serializeSearch, type SearchState } from "../lib/search-params";

/**
 * The URL is the only store for catalog filters. Reading parses it; writing serializes back with
 * `replace`, so Back leaves the catalog (or returns to it from a detail page) instead of walking
 * through every keystroke, and `preventScrollReset` keeps the grid where it is.
 */
export function useSearchState(): [SearchState, (patch: Partial<SearchState>) => void] {
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is the stable representation of `params`
  const state = useMemo(() => parseSearch(params), [key]);
  const update = useCallback(
    (patch: Partial<SearchState>) => {
      setParams((prev) => serializeSearch({ ...parseSearch(prev), ...patch }), {
        replace: true,
        preventScrollReset: true,
      });
    },
    [setParams],
  );
  return [state, update];
}
