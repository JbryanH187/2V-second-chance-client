import { act, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { detail, renderApp } from "./helpers";
import { server } from "./server";

it("the focus lands on the item's own heading, not on the loading one that disappears", async () => {
  const item = detail(1);
  server.use(
    http.get(`/api/items/${item.id}`, async () => {
      await delay(60);
      return HttpResponse.json(item);
    }),
  );
  const { router } = renderApp("/entrar");
  await screen.findByRole("heading", { level: 1 });
  await act(() => router.navigate(`/articulo/${item.id}`));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("Cargando"));
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
});
