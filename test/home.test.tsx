import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { card, page, renderApp } from "./helpers";
import { DEFAULT_ROOM, roomColor } from "../src/lib/image";

const featured = [
  card(1, { title: "Atari 2600 · Bueno", imagePath: "items/atari-2600-1-800.webp", excerpt: "El control tiene desgaste en la palanca." }),
  card(2, { title: "Chamarra de campo · Muy bueno", imagePath: "items/clothing-jacket-1-800.webp", excerpt: "Dos temporadas de pesca." }),
  card(3, { title: "Algo nuevo · Bueno", imagePath: "items/cosa-nueva-3-800.webp", excerpt: null }),
];

function serveHome(items = featured) {
  server.use(
    http.get("/api/featured", () => HttpResponse.json({ items })),
    http.get("/api/items", () => HttpResponse.json(page([card(4, { title: "Sega Dreamcast · Bueno" }), card(5, { imagePath: "placeholder/phones.svg?fill=%23025E91" }), card(6)], { total: 3 }))),
  );
}

describe("home", () => {
  it("is a rail of the featured pieces: name, price and the seller's voice as the excerpt", async () => {
    serveHome();
    renderApp("/");
    const rail = await screen.findByRole("region", { name: "Piezas destacadas" });
    expect(screen.getByRole("heading", { level: 1, name: "Lo bueno merece otra vida." })).toBeInTheDocument();
    const links = within(rail).getAllByRole("link");
    expect(links).toHaveLength(3);
    expect(links[0]).toHaveAttribute("href", `/articulo/${card(1).id}`);
    expect(within(links[0]!).getByText("Atari 2600")).toBeInTheDocument();
    expect(within(links[0]!).getByText("“El control tiene desgaste en la palanca.”")).toHaveClass("voz");
    expect(within(links[2]!).queryByText(/“/)).not.toBeInTheDocument(); // no excerpt: nothing invented
  });

  it("gives each picture a room colour from a small map by image base name, with a fallback", () => {
    expect(roomColor("items/atari-2600-1-800.webp")).toBe("#3a281b");
    expect(roomColor("items/clothing-jacket-1-800.webp")).toBe("#33291c");
    expect(roomColor("items/cosa-nueva-3-800.webp")).toBe(DEFAULT_ROOM);
    expect(roomColor(null)).toBe(DEFAULT_ROOM);
  });

  it("lights the room of the first picture and one layer per picture", async () => {
    serveHome();
    renderApp("/");
    await screen.findByRole("region", { name: "Piezas destacadas" });
    const rooms = [...document.querySelectorAll<HTMLElement>(".room")];
    expect(rooms).toHaveLength(3);
    expect(rooms.map((r) => r.style.opacity)).toEqual(["1", "0", "0"]);
    expect(rooms[1]!.style.getPropertyValue("--room")).toBe("#33291c");
  });

  it('has "Acaban de llegar" without silhouettes, and the closing line', async () => {
    serveHome();
    renderApp("/");
    const section = (await screen.findByRole("heading", { level: 2, name: "Acaban de llegar" })).closest("section")!;
    expect(within(section).getAllByRole("link", { name: /Dreamcast|Artículo 6/ }).length).toBeGreaterThan(0);
    expect(within(section).queryByText("Artículo 5")).not.toBeInTheDocument(); // placeholder-only items never show up here
    expect(within(section).getByRole("link", { name: "Ver todo" })).toHaveAttribute("href", "/buscar");
    expect(screen.getByText("Todo lo que ves aquí ya vivió algo.")).toBeInTheDocument();
    expect(screen.getByText("Quien lo tuvo te lo cuenta antes de que decidas.")).toBeInTheDocument();
  });

  it("renders no silhouette and no image of a placeholder anywhere", async () => {
    serveHome([card(1, { title: "Camisa · Bueno", imagePath: "placeholder/shirt-long.svg?fill=%23840116" })]);
    renderApp("/");
    await screen.findByRole("region", { name: "Piezas destacadas" });
    expect(document.body.innerHTML).not.toContain("placeholder/");
    expect(document.querySelector(".hero .tile")).toHaveTextContent("Camisa");
  });

  it("still shows the heading and the way in when nothing is featured", async () => {
    serveHome([]);
    renderApp("/");
    expect(await screen.findByRole("heading", { level: 1, name: "Lo bueno merece otra vida." })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Piezas destacadas" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Ver todo" }).length).toBeGreaterThan(0);
  });
});

describe("home: the rail", () => {
  async function rail() {
    server.use(
      http.get("/api/featured", () => HttpResponse.json({ items: [card(1), card(2), card(3)] })),
      http.get("/api/items", () => HttpResponse.json(page([]))),
    );
    const { container } = renderApp("/");
    await screen.findAllByRole("link", { name: /Artículo 1/ });
    const el = container.querySelector<HTMLElement>(".hero .rail")!;
    Object.defineProperty(el, "clientWidth", { configurable: true, value: 400 });
    const scrollTo = vi.fn();
    el.scrollTo = scrollTo as unknown as typeof el.scrollTo;
    const move = (x: number) => {
      el.scrollLeft = x;
      el.dispatchEvent(new Event("scroll"));
    };
    const rooms = () => [...container.querySelectorAll<HTMLElement>(".room")].map((r) => Number(r.style.opacity));
    return { el, move, scrollTo, rooms };
  }

  it("blends the room with the swipe instead of switching halfway", async () => {
    const { move, rooms } = await rail();
    move(100);
    await waitFor(() => expect(rooms()).toEqual([0.75, 0.25, 0]));
    move(800);
    await waitFor(() => expect(rooms()).toEqual([0, 0, 1]));
  });

  it("never rests between two pictures, but waits for the finger to leave", async () => {
    const { el, move, scrollTo } = await rail();
    el.dispatchEvent(new Event("touchstart"));
    move(230);
    await new Promise((r) => setTimeout(r, 250));
    expect(scrollTo).not.toHaveBeenCalled();
    el.dispatchEvent(Object.assign(new Event("touchend"), { touches: [] }));
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 400 })));
    scrollTo.mockClear();
    move(400);
    await new Promise((r) => setTimeout(r, 250));
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
