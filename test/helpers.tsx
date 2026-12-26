import { render } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { http, HttpResponse } from "msw";
import { routes } from "../src/app/routes";
import { createQueryClient } from "../src/app/query-client";
import { session } from "../src/auth/session";
import type { AuthUser, Conversation, ItemCard, ItemDetail, Message, SearchResponse } from "../src/api/types";
import { viewport } from "./setup";

export const USERS: Record<string, AuthUser> = {
  comprador: { id: "u-buyer", username: "comprador", displayName: "Comprador Demo", role: "user" },
  vendedor: { id: "u-seller", username: "vendedor", displayName: "Vendedor Demo", role: "user" },
};

export function signIn(name: keyof typeof USERS = "comprador"): AuthUser {
  const user = USERS[name]!;
  session.set({ token: `token-${name}`, user });
  return user;
}

export function card(n: number, over: Partial<ItemCard> = {}): ItemCard {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    title: `Artículo ${n}`,
    priceCents: 100000 + n * 100,
    originalPriceCents: null,
    condition: "very_good",
    category: "phones",
    brand: "Apple",
    model: `Modelo ${n}`,
    city: "Culiacán",
    imagePath: `items/foto-${n}-800.webp`,
    publishedAt: "2025-01-01T00:00:00.000Z",
    size: null,
    fit: null,
    sleeve: null,
    occasion: null,
    color: null,
    colorFamily: null,
    techFeatures: [],
    ...over,
  };
}

export function detail(n: number, over: Partial<ItemDetail> = {}): ItemDetail {
  return {
    ...card(n),
    status: "published",
    version: 1,
    reservedAt: null,
    description: "Pantalla sin rayones.",
    imageCredit: "Foto de prueba, CC BY-SA",
    material: null,
    seller: { id: USERS.vendedor!.id, displayName: "Vendedor Demo", city: "Guadalajara" },
    ...over,
  };
}

export function page(items: ItemCard[], over: Partial<SearchResponse> = {}): SearchResponse {
  return { items, nextCursor: null, total: items.length, matchMode: "fulltext", facets: {}, ...over };
}

/** Default handlers for the endpoints almost every catalog test touches. */
export const brandsHandler = http.get("/api/facets/brands", () =>
  HttpResponse.json({ brands: [{ brand: "Apple", count: 3 }, { brand: "Samsung", count: 2 }] }),
);

export function renderApp(path = "/", options: { wide?: boolean } = {}) {
  viewport.width = options.wide ? 1280 : 360;
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, refetchOnWindowFocus: false } });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient, ...utils };
}

export const searchOf = (router: { state: { location: { search: string } } }) =>
  new URLSearchParams(router.state.location.search);

export const CONVERSATION_ID = "c0000000-0000-4000-8000-000000000001";

export function conversation(over: Partial<Conversation> = {}): Conversation {
  return {
    id: CONVERSATION_ID,
    role: "buyer",
    counterpart: { displayName: "Vendedor Demo" },
    item: { id: detail(1).id, title: "Artículo 1", imagePath: "items/foto-1-800.webp", priceCents: 100100, status: "reserved" },
    holdUntil: new Date(Date.now() + 15 * 60_000).toISOString(),
    closedAt: null,
    meeting: null,
    lastMessage: null,
    unread: 0,
    ...over,
  };
}

let messageCounter = 0;
export function text(body: string, over: Partial<Message> = {}): Message {
  messageCounter++;
  return {
    // The API's ids are bigserial strings: "9" comes before "10".
    id: String(messageCounter),
    mine: false,
    kind: "text",
    body,
    meeting: null,
    createdAt: new Date(Date.UTC(2026, 0, 1, 12, 0, messageCounter)).toISOString(),
    ...over,
  };
}

export function proposal(over: { mine?: boolean; status?: "proposed" | "accepted" | "superseded"; place?: string; at?: string } = {}): Message {
  const base = text("", { kind: "meeting", body: null, mine: over.mine ?? false });
  return {
    ...base,
    meeting: {
      messageId: base.id,
      place: over.place ?? "Plaza Fiesta",
      at: over.at ?? new Date(Date.now() + 26 * 3600_000).toISOString(),
      status: over.status ?? "proposed",
      mine: over.mine ?? false,
    },
  };
}
