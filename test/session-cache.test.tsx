import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { session } from "../src/auth/session";
import { detail, renderApp, signIn } from "./helpers";

const keyOf = (userId: string) => ["items", "detail", detail(1).id, userId];
const detailKeys = (client: ReturnType<typeof renderApp>["queryClient"]) =>
  client.getQueryCache().findAll({ queryKey: ["items", "detail"] }).map((q) => String(q.queryKey[3])).sort();

function seed(client: ReturnType<typeof renderApp>["queryClient"]) {
  client.setQueryData(keyOf("u-seller"), detail(1, { status: "paused" }));
  client.setQueryData(keyOf("anon"), detail(1));
  client.setQueryData(["items", "search", "category=phones"], { items: [] });
}

describe("ending the session", () => {
  const paths: Array<[string, string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>]> = [
    ["Lo mío “Cerrar sesión”", "/mis-anuncios", (user) => user.click(screen.getByRole("button", { name: "Cerrar sesión" }))],
    ["old /cuenta link “Cerrar sesión”", "/cuenta", (user) => user.click(screen.getByRole("button", { name: "Cerrar sesión" }))],
    ["expired session (401)", "/mis-anuncios", () => Promise.resolve(session.clear({ expired: true }))],
  ];

  it.each(paths)("removes the details cached for that user and keeps anonymous ones and searches: %s", async (_n, path, end) => {
    signIn("vendedor");
    server.use(
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const { queryClient } = renderApp(path);
    seed(queryClient);
    await screen.findByRole("heading", { level: 1, name: "Lo mío" });
    await end(userEvent.setup());

    expect(detailKeys(queryClient)).toEqual(["anon"]);
    expect(queryClient.getQueryData(["items", "search", "category=phones"])).toEqual({ items: [] });
  });
});
