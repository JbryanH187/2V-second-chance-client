import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { brandsHandler, card, page, renderApp, USERS } from "./helpers";
import { safeNext } from "../src/auth/session";

describe("login", () => {
  it("logs in, stores the session and redirects to next", async () => {
    let body: unknown;
    server.use(
      brandsHandler,
      http.post("/api/auth/login", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ token: "abc.def.ghi", user: USERS.comprador });
      }),
      http.get("/api/items", () => HttpResponse.json(page([card(1)]))),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/entrar?next=%2F%3Fcategory%3Dclothing");
    await user.type(await screen.findByLabelText("Usuario"), "comprador");
    await user.type(screen.getByLabelText("Contraseña"), "comprador");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    // An old "/?category=clothing" next still works: it lands on the search it always meant.
    await waitFor(() => expect(router.state.location.pathname).toBe("/buscar"));
    expect(router.state.location.search).toBe("?category=clothing");
    expect(body).toEqual({ username: "comprador", password: "comprador" });
    expect(JSON.parse(sessionStorage.getItem("relevo.session")!)).toMatchObject({ token: "abc.def.ghi" });
    expect(await screen.findByRole("heading", { level: 1, name: "Ropa" })).toBeInTheDocument();
  });

  it("shows a Spanish error on 401 and keeps the user on the page", async () => {
    server.use(http.post("/api/auth/login", () => HttpResponse.json({ error: "invalid_credentials" }, { status: 401 })));
    const user = userEvent.setup();
    const { router } = renderApp("/entrar");
    await user.type(await screen.findByLabelText("Usuario"), "admin");
    await user.type(screen.getByLabelText("Contraseña"), "mal");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Usuario o contraseña incorrectos. Revísalos e inténtalo de nuevo.");
    expect(router.state.location.pathname).toBe("/entrar");
    expect(sessionStorage.getItem("relevo.session")).toBeNull();
    expect(screen.getByLabelText("Usuario")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Usuario")).toHaveFocus();
  });

  it("lists the demo users as shortcuts that fill the form", async () => {
    const user = userEvent.setup();
    renderApp("/entrar");
    await screen.findByLabelText("Usuario");
    expect(screen.queryByRole("button", { name: /Usar admin/ })).toBeNull(); // it moderates, and may have its own password
    for (const u of ["vendedor", "comprador", "comprador2"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^Usar ${u},`) })).toBeInTheDocument();
    }
    expect(screen.getByText(/la contraseña es igual al usuario/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Usar comprador2,/ }));
    expect(screen.getByLabelText("Usuario")).toHaveValue("comprador2");
    expect(screen.getByLabelText("Contraseña")).toHaveValue("comprador2");
  });

  it("redirects private routes to /entrar?next=", async () => {
    const { router } = renderApp("/mis-anuncios");
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(new URLSearchParams(router.state.location.search).get("next")).toBe("/mis-anuncios");
  });
});

describe("safeNext", () => {
  it("only accepts same-site paths", () => {
    expect(safeNext("/vender")).toBe("/vender");
    expect(safeNext("/buscar?category=clothing")).toBe("/buscar?category=clothing");
    for (const bad of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "", null, undefined]) {
      expect(safeNext(bad as string | null | undefined), String(bad)).toBe("/");
    }
  });
});
