import type { QueryClient } from "@tanstack/react-query";

/**
 * The one place that forgets what a session cached. Used by every way a session ends (header, account, expired 401).
 * Drops private `["me", …]` data and the item details fetched with a session (`["items", "detail", id, userId]`):
 * those carry `status`, `reservedBy`/`reservedByMe` and so on, which an anonymous visitor never sees.
 * Anonymous details (`…, "anon"`), search pages and facets are public and stay. The offline queue of unsent
 * listings lives in mutations, not queries, so it is untouched.
 */
export function clearSessionCache(queryClient: QueryClient): void {
  queryClient.removeQueries({ queryKey: ["me"] });
  queryClient.removeQueries({
    queryKey: ["items", "detail"],
    predicate: (query) => query.queryKey[3] !== "anon",
  });
}
