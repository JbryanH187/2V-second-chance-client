import { describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { detail, renderApp, signIn } from "./helpers";
import { Blob as NodeBlob } from "node:buffer";
import { answer } from "./sell-helpers";
import { setOnline } from "./online";
import { NO_PHOTO_NOTE } from "../src/routes/Sell";
import { NO_PHOTO_NOTE_EDIT } from "../src/routes/ItemFormPage";
import { fitWithin } from "../src/lib/photo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const IDEMPOTENCY_HEADER = "idempotency-key";

const photoFile = () => new File([new Uint8Array(2048)], "mi-foto.jpg", { type: "image/jpeg" });

// jsdom has neither canvas nor object URLs: the resize is covered in photo.test.ts, here it is a stand-in.
vi.mock("../src/lib/photo", async (original) => ({
  ...(await original<typeof import("../src/lib/photo")>()),
  // Node's Blob, because Node's fetch (what MSW intercepts) does not take jsdom's.
  preparePhoto: vi.fn(async () => new NodeBlob([new Uint8Array(1024)], { type: "image/webp" }) as unknown as Blob),
}));
URL.createObjectURL = () => "blob:mi-foto";
URL.revokeObjectURL = () => undefined;

describe("sell: one question per screen", () => {
  it("asks the photo first, then name, condition, price, and only for clothing one more step", async () => {
    signIn("vendedor");
    const user = userEvent.setup();
    renderApp("/vender");
    expect(await screen.findByRole("heading", { level: 1, name: "Empieza con una foto" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ahora no, seguir sin foto" }));
    expect(await screen.findByRole("heading", { level: 1, name: "¿Qué es?" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveFocus(); // each question takes the focus
    expect(screen.queryByLabelText(/^Precio/)).not.toBeInTheDocument(); // one thing per screen

    await user.selectOptions(screen.getByLabelText(/^Categoría/), "phones");
    await user.type(screen.getByLabelText(/^Nombre/), "iPhone 13");
    await user.type(screen.getByLabelText(/^Marca/), "Apple");
    await user.click(screen.getByRole("button", { name: "Seguir" }));
    await user.click(await screen.findByRole("radio", { name: /Casi no se usó|Como nuevo/ }));
    await user.click(screen.getByRole("button", { name: "Seguir" }));
    await screen.findByRole("heading", { level: 1, name: "¿Cuánto pides?" });
    expect(screen.getByRole("button", { name: "Publicar" })).toBeInTheDocument(); // phones: this is the last question
    expect(screen.queryByRole("heading", { name: "Los datos de la prenda" })).not.toBeInTheDocument();
  });

  it("adds one extra step with its required fields for clothing, with Spanish errors, and sends nothing", async () => {
    signIn("vendedor");
    let posted = false;
    server.use(http.post("/api/items", () => { posted = true; return HttpResponse.json(detail(1), { status: 201 }); }));
    const user = userEvent.setup();
    renderApp("/vender");
    await answer(user, { category: "clothing", garment: false });
    await user.click(screen.getByRole("button", { name: "Publicar" }));

    const size = screen.getByLabelText(/^Talla/);
    expect(size).toHaveAttribute("aria-invalid", "true");
    expect(within(size.closest(".field") as HTMLElement).getByText("Elige la talla.")).toBeInTheDocument();
    expect(screen.getByText("Elige el tipo de manga.")).toBeInTheDocument();
    expect(screen.getByText("Escribe el material.")).toBeInTheDocument();
    await waitFor(() => expect(size).toHaveFocus());
    expect(size).toHaveAccessibleDescription(/Elige la talla/);
    expect(posted).toBe(false);
  });

  it("does not move on with an empty answer, and says what is missing", async () => {
    signIn("vendedor");
    const user = userEvent.setup();
    renderApp("/vender");
    await user.click(await screen.findByRole("button", { name: "Ahora no, seguir sin foto" }));
    await user.click(await screen.findByRole("button", { name: "Seguir" }));
    expect(screen.getByRole("heading", { level: 1, name: "¿Qué es?" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Escribe un título de al menos 3 caracteres.");
    await waitFor(() => expect(screen.getByLabelText(/^Nombre/)).toHaveFocus());
  });

  it("the header's back button goes to the previous question, keeping what was typed", async () => {
    signIn("vendedor");
    const user = userEvent.setup();
    renderApp("/vender");
    await user.click(await screen.findByRole("button", { name: "Ahora no, seguir sin foto" }));
    await user.type(await screen.findByLabelText(/^Nombre/), "Guayabera");
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Empieza con una foto" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ahora no, seguir sin foto" }));
    expect(await screen.findByLabelText(/^Nombre/)).toHaveValue("Guayabera");
  });

  it("converts pesos to cents, uses the name as model, sends an Idempotency-Key, and reuses it when the same payload is retried", async () => {
    signIn("vendedor");
    const seen: Array<{ idem: string | null; body: Record<string, unknown>; auth: string | null }> = [];
    let attempts = 0;
    server.use(
      http.post("/api/items", async ({ request }) => {
        attempts++;
        seen.push({
          idem: request.headers.get(IDEMPOTENCY_HEADER),
          body: (await request.json()) as Record<string, unknown>,
          auth: request.headers.get("authorization"),
        });
        return attempts === 1 ? HttpResponse.json({ error: "boom" }, { status: 500 }) : HttpResponse.json(detail(1), { status: 201 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/vender");
    await answer(user, { category: "phones", originalPrice: "2000", publish: true });
    expect(await screen.findByText("No pudimos guardar el anuncio. Inténtalo de nuevo.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));

    expect(seen).toHaveLength(2);
    expect(seen[0]!.idem).toMatch(UUID);
    expect(seen[1]!.idem).toBe(seen[0]!.idem);
    expect(seen[0]!.auth).toBe("Bearer token-vendedor");
    expect(seen[0]!.body).toMatchObject({
      title: "Camisa de lino azul",
      model: "Camisa de lino azul",
      brand: "Columbia",
      category: "phones",
      priceCents: 149990,
      originalPriceCents: 200000,
      status: "published",
      city: "Culiacán",
      condition: "very_good",
    });
    expect(seen[0]!.body).not.toHaveProperty("size");
    expect(seen[0]!.body).not.toHaveProperty("imagePath"); // no photo, and never a drawn silhouette
  });

  it("generates a new Idempotency-Key when the payload changed between attempts", async () => {
    signIn("vendedor");
    const sent: string[] = [];
    server.use(
      http.post("/api/items", ({ request }) => {
        sent.push(request.headers.get(IDEMPOTENCY_HEADER)!);
        return HttpResponse.json({ error: "boom" }, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/vender");
    await answer(user, { category: "phones", publish: true });
    await screen.findByText("No pudimos guardar el anuncio. Inténtalo de nuevo.");
    await user.type(screen.getByLabelText(/^Ciudad/), " Norte");
    await user.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).not.toBe(sent[0]);
  });

  it("sends the clothing fields and tech features", async () => {
    signIn("vendedor");
    let body: Record<string, unknown> = {};
    server.use(
      http.post("/api/items", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(detail(1), { status: 201 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/vender");
    await answer(user, { category: "clothing", garment: {} });
    await user.click(screen.getByRole("checkbox", { name: "UPF 50+" }));
    await user.click(screen.getByRole("button", { name: "Publicar" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(body).toMatchObject({
      category: "clothing", status: "published", size: "M", fit: "men", sleeve: "long", occasion: "sea",
      color: "Azul marino", colorFamily: "sea", material: "Lino", techFeatures: ["upf50"],
    });
    expect(body).not.toHaveProperty("imagePath");
  });

  it("maps API validation errors back to the question that owns the field", async () => {
    signIn("vendedor");
    server.use(
      http.post("/api/items", () =>
        HttpResponse.json(
          { error: "validation_error", details: [{ path: "priceCents", message: "Too big" }, { path: "brand", message: "Required" }] },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp("/vender");
    await answer(user, { category: "phones", publish: true });
    // "brand" belongs to an earlier question than "price": the wizard goes back to it
    expect(await screen.findByRole("heading", { level: 1, name: "¿Qué es?" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Marca/)).toHaveAttribute("aria-invalid", "true");
  });
});

describe("sell: the photo (S7)", () => {
  it("resizes it, uploads the raw bytes to /api/uploads and sends the returned path with the listing", async () => {
    signIn("vendedor");
    let upload: { type: string | null; size: number; auth: string | null } | null = null;
    let body: Record<string, unknown> = {};
    server.use(
      http.post("/api/uploads", async ({ request }) => {
        upload = { type: request.headers.get("content-type"), size: (await request.arrayBuffer()).byteLength, auth: request.headers.get("authorization") };
        return HttpResponse.json({ imagePath: "uploads/0b6c1f0e-1111-4222-8333-444455556666.webp" }, { status: 201 });
      }),
      http.post("/api/items", async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(detail(1), { status: 201 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/vender");
    await answer(user, { category: "phones", photo: photoFile(), publish: true });
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(upload).toEqual({ type: "image/webp", size: 1024, auth: "Bearer token-vendedor" });
    expect(body.imagePath).toBe("uploads/0b6c1f0e-1111-4222-8333-444455556666.webp");
  });

  it.each([["/vender", "create"], ["/mis-anuncios", "edit"]])("tapping twice while the photo uploads sends one photo and one listing (%s)", async (_, mode) => {
    signIn("vendedor");
    let uploads = 0;
    let saves = 0;
    let finish = () => {};
    const slow = new Promise<void>((r) => { finish = r; });
    const saved = () => { saves++; return HttpResponse.json(detail(1), { status: 201 }); };
    const mine = detail(1, { status: "published" });
    server.use(
      http.post("/api/uploads", async () => {
        uploads++;
        await slow;
        return HttpResponse.json({ imagePath: `uploads/0b6c1f0e-1111-4222-8333-44445555666${uploads}.webp` }, { status: 201 });
      }),
      http.post("/api/items", saved),
      http.patch("/api/items/:id", saved),
      http.get("/api/items/:id", () => HttpResponse.json(mine)),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    const { router } = renderApp(mode === "create" ? "/vender" : `/mis-anuncios/${mine.id}/editar`);
    if (mode === "create") await answer(user, { category: "phones", photo: photoFile() });
    else await user.upload(await screen.findByLabelText(/(Cambiar|Agregar) foto/), photoFile());
    const form = document.querySelector("form")!;
    // Two taps in the same instant, before React paints, and a third while the photo is on its way.
    act(() => { form.requestSubmit(); form.requestSubmit(); });
    await waitFor(() => expect(uploads).toBeGreaterThan(0));
    expect(form.querySelector("button.btn")).toBeDisabled();
    act(() => form.requestSubmit());
    finish();
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect({ uploads, saves }).toEqual({ uploads: 1, saves: 1 });
  });

  it("shows the chosen photo with the scene and takes it to the next question", async () => {
    signIn("vendedor");
    const user = userEvent.setup();
    renderApp("/vender");
    await user.upload(await screen.findByLabelText("Elegir foto"), photoFile());
    expect(screen.getByRole("img", { name: "Tu foto" })).toHaveAttribute("src", "blob:mi-foto");
    expect(document.querySelector(".pic .wake")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Seguir" })).toBeInTheDocument(); // no longer "seguir sin foto"
  });

  it.each([
    [415, "Ese formato no sirve. Usa una foto JPG, PNG o WebP."],
    [413, "La foto pesa más de 4 MB. Prueba con otra."],
    [500, "No pudimos subir la foto. Inténtalo de nuevo."],
  ])("when the upload answers %i it says so, goes back to the photo and sends no listing", async (status, message) => {
    signIn("vendedor");
    let posted = false;
    server.use(
      http.post("/api/uploads", () => HttpResponse.json({ error: "x" }, { status })),
      http.post("/api/items", () => { posted = true; return HttpResponse.json(detail(1), { status: 201 }); }),
    );
    const user = userEvent.setup();
    renderApp("/vender");
    await answer(user, { category: "phones", photo: photoFile(), publish: true });
    expect(await screen.findByRole("heading", { level: 1, name: "Empieza con una foto" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(posted).toBe(false);
  });

  it("offline: queues the listing WITHOUT the photo, never calls /api/uploads, and tells the person", async () => {
    signIn("vendedor");
    let uploads = 0;
    server.use(http.post("/api/uploads", () => { uploads++; return HttpResponse.json({ imagePath: "uploads/x.webp" }, { status: 201 }); }));
    setOnline(false);
    const user = userEvent.setup();
    const { router, queryClient } = renderApp("/vender");
    await answer(user, { category: "phones", photo: photoFile(), publish: true });
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(await screen.findByText("Guardado. Se enviará cuando vuelva la conexión.")).toBeInTheDocument();
    expect(screen.getByText(NO_PHOTO_NOTE)).toBeInTheDocument();
    expect(uploads).toBe(0);
    const [queued] = queryClient.getMutationCache().getAll().map((m) => (m.state.variables as { payload: Record<string, unknown> }).payload);
    expect(queued).toMatchObject({ title: "Camisa de lino azul" });
    expect(queued).not.toHaveProperty("imagePath");
  });
});

describe("photo resize", () => {
  it("fits the longest side in 1600 and never enlarges", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("edit listing form", () => {
  const item = detail(1, {
    version: 3,
    title: "iPhone 13",
    brand: "Apple",
    model: "iPhone 13",
    priceCents: 850000,
    originalPriceCents: 1000000,
    city: "Culiacán",
  });
  const url = `/api/items/${item.id}`;

  it("loads the item, sends If-Match with the loaded version and an Idempotency-Key, and omits category", async () => {
    signIn("vendedor");
    let headers: Headers | null = null;
    let body: Record<string, unknown> = {};
    server.use(
      http.get(url, () => HttpResponse.json(item)),
      http.patch(url, async ({ request }) => {
        headers = request.headers;
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...item, version: 4 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/mis-anuncios/${item.id}/editar`);

    const price = await screen.findByLabelText(/^Precio \(MXN\)/);
    expect(price).toHaveValue("8500");
    expect(screen.getByLabelText(/^Categoría/)).toBeDisabled();
    await user.clear(price);
    await user.type(price, "8200.50");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(headers!.get("if-match")).toBe("3");
    expect(headers!.get(IDEMPOTENCY_HEADER)).toMatch(UUID);
    expect(body.priceCents).toBe(820050);
    expect(body).not.toHaveProperty("category");
    expect(body).not.toHaveProperty("status");
  });

  it('on 409 version_conflict shows "Alguien editó este anuncio; recarga para ver la versión actual" and reloads on demand', async () => {
    signIn("vendedor");
    let current = item;
    server.use(
      http.get(url, () => HttpResponse.json(current)),
      http.patch(url, () => HttpResponse.json({ error: "version_conflict", currentVersion: 4 }, { status: 409 })),
    );
    const user = userEvent.setup();
    const { router } = renderApp(`/mis-anuncios/${item.id}/editar`);
    await user.click(await screen.findByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Alguien editó este anuncio; recarga para ver la versión actual",
    );
    expect(router.state.location.pathname).toContain("/editar");

    current = { ...item, version: 4, title: "iPhone 13 (editado por otra persona)" };
    await user.click(screen.getByRole("button", { name: "Recargar anuncio" }));
    expect(await screen.findByDisplayValue("iPhone 13 (editado por otra persona)")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("edit listing form: the photo", () => {
  const base = { version: 3, title: "iPhone 13", brand: "Apple", model: "iPhone 13", priceCents: 850000, city: "Culiacán" };
  const NEW_PATH = "uploads/0b6c1f0e-1111-4222-8333-444455556666.webp";

  function serveEdit(item: ReturnType<typeof detail>) {
    const seen: { upload: { type: string | null; size: number } | null; patch: Record<string, unknown> | null; uploads: number } = { upload: null, patch: null, uploads: 0 };
    server.use(
      http.get(`/api/items/${item.id}`, () => HttpResponse.json(item)),
      http.post("/api/uploads", async ({ request }) => {
        seen.uploads++;
        seen.upload = { type: request.headers.get("content-type"), size: (await request.arrayBuffer()).byteLength };
        return HttpResponse.json({ imagePath: NEW_PATH }, { status: 201 });
      }),
      http.patch(`/api/items/${item.id}`, async ({ request }) => {
        seen.patch = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...item, version: 4 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    return seen;
  }

  it("without a photo: a typographic tile with the name (never a silhouette) and \"Agregar foto\"", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "placeholder/phones.svg?fill=%23025E91" });
    serveEdit(item);
    renderApp(`/mis-anuncios/${item.id}/editar`);
    expect(await screen.findByLabelText("Agregar foto")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cambiar foto")).not.toBeInTheDocument();
    expect(document.querySelector(".pic .tile")).toHaveTextContent("iPhone 13");
    expect(document.body.innerHTML).not.toContain("placeholder/");
  });

  it("with a photo: shows the current picture and \"Cambiar foto\"", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "items/apple-iphone-13-1-800.webp" });
    serveEdit(item);
    renderApp(`/mis-anuncios/${item.id}/editar`);
    expect(await screen.findByLabelText("Cambiar foto")).toBeInTheDocument();
    expect(screen.queryByLabelText("Agregar foto")).not.toBeInTheDocument();
    expect(document.querySelector(".pic img")).toHaveAttribute("src", "/media/items/apple-iphone-13-1-800.webp");
  });

  it("previews the new picture, uploads it on save and PATCHes imagePath with If-Match", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "items/apple-iphone-13-1-800.webp" });
    const seen = serveEdit(item);
    const user = userEvent.setup();
    const { router } = renderApp(`/mis-anuncios/${item.id}/editar`);
    await user.upload(await screen.findByLabelText("Cambiar foto"), photoFile());
    expect(screen.getByRole("img", { name: "Tu foto" })).toHaveAttribute("src", "blob:mi-foto");
    expect(seen.uploads).toBe(0); // chosen, not uploaded yet
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(seen.upload).toEqual({ type: "image/webp", size: 1024 });
    expect(seen.patch).toMatchObject({ imagePath: NEW_PATH });
  });

  it("keeps the current picture (no imagePath, no upload) when the photo was not changed", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "items/apple-iphone-13-1-800.webp" });
    const seen = serveEdit(item);
    const user = userEvent.setup();
    const { router } = renderApp(`/mis-anuncios/${item.id}/editar`);
    await user.click(await screen.findByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(seen.uploads).toBe(0);
    expect(seen.patch).not.toHaveProperty("imagePath");
  });

  it("adding a photo to a listing that had none works the same", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: null });
    const seen = serveEdit(item);
    const user = userEvent.setup();
    const { router } = renderApp(`/mis-anuncios/${item.id}/editar`);
    await user.upload(await screen.findByLabelText("Agregar foto"), photoFile());
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(seen.patch).toMatchObject({ imagePath: NEW_PATH });
  });

  it.each([
    [415, "Ese formato no sirve. Usa una foto JPG, PNG o WebP."],
    [413, "La foto pesa más de 4 MB. Prueba con otra."],
  ])("when the upload answers %i it says so and sends no PATCH", async (status, message) => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "items/apple-iphone-13-1-800.webp" });
    const seen = serveEdit(item);
    server.use(http.post("/api/uploads", () => HttpResponse.json({ error: "x" }, { status })));
    const user = userEvent.setup();
    renderApp(`/mis-anuncios/${item.id}/editar`);
    await user.upload(await screen.findByLabelText("Cambiar foto"), photoFile());
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(seen.patch).toBeNull();
  });

  it("offline: saves WITHOUT the new photo, never calls /api/uploads, and says so", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "items/apple-iphone-13-1-800.webp" });
    const seen = serveEdit(item);
    const user = userEvent.setup();
    const { router, queryClient } = renderApp(`/mis-anuncios/${item.id}/editar`);
    await user.upload(await screen.findByLabelText("Cambiar foto"), photoFile());
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(await screen.findByText("Guardado. Se enviará cuando vuelva la conexión.")).toBeInTheDocument();
    expect(screen.getByText(NO_PHOTO_NOTE_EDIT)).toBeInTheDocument();
    expect(seen.uploads).toBe(0);
    const [queued] = queryClient.getMutationCache().getAll().map((m) => (m.state.variables as { payload: Record<string, unknown> }).payload);
    expect(queued).toMatchObject({ title: "iPhone 13" });
    expect(queued).not.toHaveProperty("imagePath");
  });

  it("offline with no new photo chosen: no photo note at all", async () => {
    signIn("vendedor");
    const item = detail(1, { ...base, imagePath: "items/apple-iphone-13-1-800.webp" });
    serveEdit(item);
    const user = userEvent.setup();
    const { router } = renderApp(`/mis-anuncios/${item.id}/editar`);
    await screen.findByLabelText("Cambiar foto");
    setOnline(false);
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(await screen.findByText("Guardado. Se enviará cuando vuelva la conexión.")).toBeInTheDocument();
    expect(screen.queryByText(NO_PHOTO_NOTE_EDIT)).not.toBeInTheDocument();
  });
});
