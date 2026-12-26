import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";
import { fetchBrands, fetchConversations, fetchFeatured, fetchItem, fetchOwnItems, fetchReservations, fetchSearch } from "./items";
import type { Category } from "../lib/domain";
import { serializeSearch, toApiParams, type SearchState } from "../lib/search-params";

export const PAGE_SIZE = 24;
export const SEARCH_STALE_MS = 30_000;

export const queryKeys = {
  search: (state: SearchState) => ["items", "search", serializeSearch(state).toString()] as const,
  brands: (category: Category | null) => ["facets", "brands", category] as const,
  item: (id: string, userId: string | null) => ["items", "detail", id, userId ?? "anon"] as const,
  ownItems: (userId: string) => ["me", userId, "items"] as const,
  reservations: (userId: string) => ["me", userId, "reservations"] as const,
  conversations: (userId: string) => ["me", userId, "conversations"] as const,
  featured: () => ["items", "featured"] as const,
};

/** The whole search state is in the key, so each distinct URL has its own cached pages. */
export const searchQuery = (state: SearchState) =>
  infiniteQueryOptions({
    queryKey: queryKeys.search(state),
    // The signal comes from TanStack Query: it aborts the fetch when the key changes or the page unmounts.
    queryFn: ({ pageParam, signal }) =>
      fetchSearch(toApiParams(state, { limit: PAGE_SIZE, cursor: pageParam }), signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    staleTime: SEARCH_STALE_MS,
    // Keep the grid on screen while the next filter combination loads (no skeleton flash).
    placeholderData: keepPreviousData,
    // Long enough for "go to detail and come back" to find the pages (and the scroll height) intact.
    gcTime: 30 * 60_000,
  });

export const brandsQuery = (category: Category | null) =>
  queryOptions({
    queryKey: queryKeys.brands(category),
    queryFn: ({ signal }) => fetchBrands(category, signal),
    staleTime: 5 * 60_000,
  });

export const itemQuery = (id: string, userId: string | null) =>
  queryOptions({
    queryKey: queryKeys.item(id, userId),
    queryFn: ({ signal }) => fetchItem(id, signal),
    staleTime: 15_000,
  });

export const ownItemsQuery = (userId: string) =>
  infiniteQueryOptions({
    queryKey: queryKeys.ownItems(userId),
    queryFn: ({ pageParam, signal }) => fetchOwnItems(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });

export const reservationsQuery = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.reservations(userId),
    queryFn: ({ signal }) => fetchReservations(signal),
  });

/** Public and curated: persisted with the other reads, so the home opens offline. */
export const featuredQuery = () =>
  queryOptions({
    queryKey: queryKeys.featured(),
    queryFn: ({ signal }) => fetchFeatured(signal),
    staleTime: 60_000,
  });

/** Under ["me"]: private, never written to disk, dropped on every sign-out. */
export const conversationsQuery = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.conversations(userId),
    queryFn: ({ signal }) => fetchConversations(signal),
    staleTime: 0,
  });
