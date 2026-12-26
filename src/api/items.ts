import { api } from "./client";
import type {
  AuthUser, BrandsResponse, ConversationResponse, ConversationsResponse, FeaturedResponse, ItemDetail,
  LoginResponse, Message, OwnItem, OwnItemsResponse, ReservationsResponse, SearchResponse, UploadResponse,
} from "./types";
import type { Category } from "../lib/domain";

// Reads

export const fetchSearch = (params: URLSearchParams, signal?: AbortSignal) =>
  api<SearchResponse>("/api/items", { query: params, auth: false, ...(signal ? { signal } : {}) });

export const fetchBrands = (category: Category | null, signal?: AbortSignal) =>
  api<BrandsResponse>("/api/facets/brands", {
    query: { category },
    auth: false,
    ...(signal ? { signal } : {}),
  });

export const fetchItem = (id: string, signal?: AbortSignal) =>
  api<ItemDetail>(`/api/items/${encodeURIComponent(id)}`, signal ? { signal } : {});

export const fetchOwnItems = (cursor: string | null, signal?: AbortSignal) =>
  api<OwnItemsResponse>("/api/me/items", {
    query: { limit: 20, cursor },
    ...(signal ? { signal } : {}),
  });

export const fetchReservations = (signal?: AbortSignal) =>
  api<ReservationsResponse>("/api/me/reservations", signal ? { signal } : {});

export const fetchFeatured = (signal?: AbortSignal) =>
  api<FeaturedResponse>("/api/featured", { auth: false, ...(signal ? { signal } : {}) });

export const fetchConversations = (signal?: AbortSignal) =>
  api<ConversationsResponse>("/api/me/conversations", signal ? { signal } : {});

/** `after` is the id of the last message already on screen: only newer ones come back. */
export const fetchConversation = (id: string, after: string | null, signal?: AbortSignal) =>
  api<ConversationResponse>(`/api/conversations/${encodeURIComponent(id)}`, {
    query: { after },
    ...(signal ? { signal } : {}),
  });

export const fetchMe = (signal?: AbortSignal) => api<AuthUser>("/api/auth/me", signal ? { signal } : {});

// Mutations. Plain async functions on purpose: T9 wraps them in persisted, retryable mutations.

export const login = (username: string, password: string) =>
  api<LoginResponse>("/api/auth/login", { method: "POST", body: { username, password }, auth: false });

export const createItem = (payload: Record<string, unknown>, idempotencyKey: string) =>
  api<ItemDetail>("/api/items", {
    method: "POST",
    body: payload,
    headers: { "Idempotency-Key": idempotencyKey },
  });

export const updateItem = (id: string, payload: Record<string, unknown>, version: number, idempotencyKey: string) =>
  api<ItemDetail>(`/api/items/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: payload,
    headers: { "If-Match": String(version), "Idempotency-Key": idempotencyKey },
  });

export const publishItem = (id: string) =>
  api<OwnItem>(`/api/items/${encodeURIComponent(id)}/publish`, { method: "POST" });
export const pauseItem = (id: string) =>
  api<OwnItem>(`/api/items/${encodeURIComponent(id)}/pause`, { method: "POST" });
export const deleteItem = (id: string) => api<void>(`/api/items/${encodeURIComponent(id)}`, { method: "DELETE" });

export const reserveItem = (id: string) =>
  api<ItemDetail>(`/api/items/${encodeURIComponent(id)}/reserve`, { method: "POST" });
export const cancelReservation = (id: string) =>
  api<ItemDetail>(`/api/items/${encodeURIComponent(id)}/cancel-reservation`, { method: "POST" });

export const sellItem = (id: string) =>
  api<ItemDetail>(`/api/items/${encodeURIComponent(id)}/sell`, { method: "POST" });

// Chat. Messages and proposals carry an Idempotency-Key: a retry after a failure never posts twice.

export const sendMessage = (conversationId: string, body: string, idempotencyKey: string) =>
  api<Message>(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: "POST",
    body: { body },
    headers: { "Idempotency-Key": idempotencyKey },
  });

export const proposeMeeting = (conversationId: string, place: string, at: string, idempotencyKey: string) =>
  api<Message>(`/api/conversations/${encodeURIComponent(conversationId)}/meetings`, {
    method: "POST",
    body: { place, at },
    headers: { "Idempotency-Key": idempotencyKey },
  });

export const acceptMeeting = (conversationId: string, messageId: string) =>
  api<Message>(
    `/api/conversations/${encodeURIComponent(conversationId)}/meetings/${encodeURIComponent(messageId)}/accept`,
    { method: "POST" },
  );

/** The raw bytes of the (already resized) photo. */
export const uploadPhoto = (photo: Blob, signal?: AbortSignal) =>
  api<UploadResponse>("/api/uploads", { method: "POST", body: photo, ...(signal ? { signal } : {}) });
