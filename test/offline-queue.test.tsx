import { describe, expect, it } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { brandsHandler, card, detail, page, signIn, USERS } from "./helpers";
import { readPersistedQueue, renderPersistedApp, setOnline } from "./offline-helpers";
import { answer } from "./sell-helpers";
import { session } from "../src/auth/session";
import type { ListingVars } from "../src/offline/listing-queue";
import type { OwnItem } from "../src/api/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const QUEUED = "Guardado. Se enviará cuando vuelva la conexión.";
const own = (n: number): OwnItem => ({ ...card(n), status: "published", version: 1 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Posted { key: string | null; auth: string | null; body: Record<string, unknown> }

/** POST /api/items handler that records each request and answers with the next status in `script`. */
function serveCreate(script: Array<201 | 503 | 401>) {
  const posted: Posted[] = [];
  let created = false;
  server.use(
    http.post("/api/items", async ({ request }) => {
      posted.push({
        key: request.headers.get("idempotency-key"),
        auth: request.headers.get("authorization"),
        body: (await request.json()) as Record<string, unknown>,
      });
      const status = script[Math.min(posted.length, script.length) - 1]!;
      if (status === 201) {
        created = true;
        return HttpResponse.json(detail(1, { title: "Camisa de lino azul" }), { status: 201 });
      }
      return HttpResponse.json({ error: status === 401 ? "unauthorized" : "unavailable" }, { status });
    }),
    http.get("/api/me/items", () => HttpResponse.json({ items: created ? [own(1)] : [], nextCursor: null })),
    http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
  );
  return posted;
}

async function queueOneCreateOffline(user: ReturnType<typeof userEvent.setup>) {
  setOnline(false);
  const app = renderPersistedApp("/vender");
  await answer(user, { category: "phones", publish: true });
  expect(await screen.findByText(QUEUED)).toBeInTheDocument();
  return app;
}

describe("offline create (D9 queue)", () => {
  it("pauses offline, survives a reload, and sends exactly one request with the original Idempotency-Key", async () => {
    signIn("vendedor");
    const posted = serveCreate([201]);
    const user = userEvent.setup();

    const first = await queueOneCreateOffline(user);
    expect(screen.getByRole("heading", { name: "Pendientes" })).toBeInTheDocument();
    const row = screen.getByText("Camisa de lino azul").closest("li")!;
    expect(within(row).getByText("En espera")).toBeInTheDocument();
    expect(posted).toHaveLength(0);

    // The queue is on disk with the key generated when the form was submitted.
    await waitFor(async () => expect(await readPersistedQueue(first.persistence)).toHaveLength(1));
    const [persisted] = await readPersistedQueue(first.persistence);
    const persistedVars = persisted!.state.variables as ListingVars;
    expect(persistedVars.idempotencyKey).toMatch(UUID);
    expect(persistedVars.userId).toBe(USERS.vendedor!.id);

    // "Reload": a brand new QueryClient over the same IndexedDB.
    first.unmount();
    renderPersistedApp("/mis-anuncios");
    const restored = (await screen.findByText("Camisa de lino azul")).closest("li")!;
    expect(within(restored).getByText("En espera")).toBeInTheDocument();
    expect(posted).toHaveLength(0);

    setOnline(true);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]!.key).toBe(persistedVars.idempotencyKey);
    expect(posted[0]!.auth).toBe("Bearer token-vendedor");
    expect(posted[0]!.body).toMatchObject({ title: "Camisa de lino azul", priceCents: 149990, status: "published" });

    await waitFor(() => expect(screen.queryByRole("heading", { name: "Pendientes" })).not.toBeInTheDocument());
    expect(await screen.findByText("Artículo 1")).toBeInTheDocument(); // the list refreshed with the created item
    await sleep(100);
    expect(posted).toHaveLength(1);
  });

  it("keeps the item queued on 503 and retries it on the next reconnect with the same key", async () => {
    signIn("vendedor");
    const posted = serveCreate([503, 201]);
    const user = userEvent.setup();
    await queueOneCreateOffline(user);

    setOnline(true);
    await waitFor(() => expect(posted).toHaveLength(1));
    const row = (await screen.findByText("Camisa de lino azul")).closest("li")!;
    await waitFor(() => expect(within(row).getByText("En espera")).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "Pendientes con problema" })).not.toBeInTheDocument();
    await sleep(150);
    expect(posted).toHaveLength(1); // no hot loop: it waits for the next reconnect

    setOnline(false);
    setOnline(true);
    await waitFor(() => expect(posted).toHaveLength(2));
    expect(posted[1]!.key).toBe(posted[0]!.key);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Pendientes" })).not.toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "Pendientes con problema" })).not.toBeInTheDocument();
  });

  it("keeps the queue when the token expires, prompts login, and resumes after login", async () => {
    signIn("vendedor");
    const posted = serveCreate([401, 201]);
    const user = userEvent.setup();
    const app = await queueOneCreateOffline(user);

    setOnline(true);
    await waitFor(() => expect(app.router.state.location.pathname).toBe("/entrar"));
    expect(posted).toHaveLength(1);
    expect(sessionStorage.getItem("relevo.session")).toBeNull();
    // The location changes before the lazy login route has rendered.
    expect(await screen.findByText(/Tienes anuncios guardados sin enviar/)).toBeInTheDocument();
    await sleep(100);
    expect(posted).toHaveLength(1); // nothing is retried while there is no session

    act(() => session.set({ token: "token-nuevo", user: USERS.vendedor! }));
    await waitFor(() => expect(posted).toHaveLength(2));
    expect(posted[1]!.key).toBe(posted[0]!.key);
    expect(posted[1]!.auth).toBe("Bearer token-nuevo");
  });
});

describe("offline edit conflicts (server wins)", () => {
  const item = detail(1, { version: 3, title: "iPhone 13", brand: "Apple", model: "iPhone 13", priceCents: 850000, city: "Culiacán" });
  const url = `/api/items/${item.id}`;

  it("moves a 409 version_conflict to 'Pendientes con problema' with 'Abrir anuncio' and never retries it", async () => {
    signIn("vendedor");
    const patches: Array<{ ifMatch: string | null; key: string | null }> = [];
    server.use(
      http.get(url, () => HttpResponse.json(item)),
      http.patch(url, ({ request }) => {
        patches.push({ ifMatch: request.headers.get("if-match"), key: request.headers.get("idempotency-key") });
        return HttpResponse.json({ error: "version_conflict", currentVersion: 4 }, { status: 409 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [{ ...own(1), id: item.id, title: "iPhone 13", version: 4 }], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    const { unmount } = renderPersistedApp(`/mis-anuncios/${item.id}/editar`);
    const price = await screen.findByLabelText(/^Precio \(MXN\)/);
    await user.clear(price);
    await user.type(price, "8200");

    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByText(QUEUED)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pendientes" })).toBeInTheDocument();
    expect(patches).toHaveLength(0);

    setOnline(true);
    const problems = (await screen.findByRole("heading", { name: "Pendientes con problema" })).closest("section")!;
    expect(patches).toEqual([{ ifMatch: "3", key: expect.stringMatching(UUID) }]);
    expect(within(problems).getByText("iPhone 13")).toBeInTheDocument();
    expect(within(problems).getByText(/Alguien editó este anuncio/)).toBeInTheDocument();
    expect(within(problems).getByRole("link", { name: /Abrir anuncio/ })).toHaveAttribute("href", `/mis-anuncios/${item.id}/editar`);
    expect(screen.queryByRole("heading", { name: "Pendientes" })).not.toBeInTheDocument();

    // No automatic retry, not even across reconnects.
    setOnline(false);
    setOnline(true);
    await sleep(150);
    expect(patches).toHaveLength(1);

    // It is on disk: it survives a reload.
    unmount();
    renderPersistedApp("/mis-anuncios");
    expect(await screen.findByRole("heading", { name: "Pendientes con problema" })).toBeInTheDocument();
    expect(screen.getByText(/Alguien editó este anuncio/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Descartar/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Pendientes con problema" })).not.toBeInTheDocument());
  });

  it.each([
    [403, { error: "forbidden" }, /ya no tienes permiso/i],
    [404, { error: "not_found" }, /ya no existe/i],
    [409, { error: "invalid_state", status: "reserved" }, /cambió de estado/i],
  ])("moves a %i to the problem list, without 'Abrir anuncio'", async (status, body, message) => {
    signIn("vendedor");
    let patches = 0;
    server.use(
      http.get(url, () => HttpResponse.json(item)),
      http.patch(url, () => { patches++; return HttpResponse.json(body, { status }); }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    renderPersistedApp(`/mis-anuncios/${item.id}/editar`);
    await screen.findByLabelText(/^Precio \(MXN\)/);
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await screen.findByText(QUEUED);
    setOnline(true);
    const problems = (await screen.findByRole("heading", { name: "Pendientes con problema" })).closest("section")!;
    expect(within(problems).getByText(message)).toBeInTheDocument();
    expect(within(problems).queryByRole("link", { name: /Abrir anuncio/ })).not.toBeInTheDocument();
    expect(within(problems).getByRole("button", { name: /Descartar/ })).toBeInTheDocument();
    await sleep(100);
    expect(patches).toBe(1);
  });
});

describe("offline read cache and online-only reserve", () => {
  it("shows a catalog you already saw when you open the app offline, with the banner", async () => {
    server.use(brandsHandler, http.get("/api/items", () => HttpResponse.json(page([card(1), card(2)], { total: 2 }))));
    const first = renderPersistedApp("/buscar?q=a");
    expect(await screen.findByRole("link", { name: /Artículo 1/ })).toBeInTheDocument();
    expect(screen.queryByText("Sin conexión · Mostrando lo último que viste")).not.toBeInTheDocument();
    await waitFor(async () => {
      const saved = await first.persistence.cache.persister.restoreClient();
      expect(saved?.clientState.queries.some((q) => q.queryKey[0] === "items")).toBe(true);
    });
    first.unmount();

    setOnline(false); // no handlers left for the API: any request would fail the test
    server.resetHandlers();
    renderPersistedApp("/buscar?q=a");
    expect(await screen.findByRole("link", { name: /Artículo 2/ })).toBeInTheDocument();
    expect(screen.getByText("Sin conexión · Mostrando lo último que viste")).toBeInTheDocument();
    setOnline(true);
    await waitFor(() => expect(screen.queryByText("Sin conexión · Mostrando lo último que viste")).not.toBeInTheDocument());
  });

  it("disables reserving while offline, never calls the API, and enables it again on reconnect", async () => {
    signIn("comprador");
    const id = detail(1).id;
    let reserved = 0;
    server.use(
      http.get(`/api/items/${id}`, () => HttpResponse.json(detail(1, { reservedByMe: false }))),
      http.post(`/api/items/${id}/reserve`, () => { reserved++; return HttpResponse.json(detail(1)); }),
    );
    const first = renderPersistedApp(`/articulo/${id}`);
    await screen.findByRole("button", { name: "Apartar" });
    await waitFor(async () => {
      const saved = await first.persistence.cache.persister.restoreClient();
      expect(saved?.clientState.queries.some((q) => q.queryKey[1] === "detail")).toBe(true);
    });
    first.unmount();

    setOnline(false);
    const user = userEvent.setup();
    renderPersistedApp(`/articulo/${id}`);
    const button = await screen.findByRole("button", { name: "Apartar" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Necesitas conexión para apartar")).toBeInTheDocument();
    await user.click(button);
    expect(reserved).toBe(0);

    setOnline(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "Apartar" })).toBeEnabled());
  });
});
