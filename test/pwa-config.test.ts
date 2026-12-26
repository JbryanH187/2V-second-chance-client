import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { manifest, runtimeCaching, catalogReadMatcher } from "../pwa.config";

const root = resolve(__dirname, "..");

function pngSize(path: string): { width: number; height: number } {
  const buf = readFileSync(resolve(root, "public", path));
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("web manifest", () => {
  it("has the identity fields from D9", () => {
    expect(manifest).toMatchObject({
      name: "2V · Second Chance",
      short_name: "2V",
      lang: "es-MX",
      theme_color: "#16100c",
      background_color: "#16100c",
      display: "standalone",
      start_url: "/",
    });
  });

  it("declares 192, 512 and maskable PNG icons that exist with those sizes", () => {
    const icons = manifest.icons ?? [];
    const pick = (sizes: string, purpose: string) => icons.find((i) => i.sizes === sizes && (i.purpose ?? "any") === purpose);
    for (const [sizes, purpose] of [["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]] as const) {
      const icon = pick(sizes, purpose);
      expect(icon, `${sizes} ${purpose}`).toBeDefined();
      expect(icon!.type).toBe("image/png");
      const [w, h] = sizes.split("x").map(Number);
      expect(pngSize(icon!.src.replace(/^\//, ""))).toEqual({ width: w, height: h });
    }
  });

  it("declares install screenshots that exist with their real size", () => {
    const shots = manifest.screenshots ?? [];
    expect(shots.length).toBeGreaterThanOrEqual(2);
    for (const s of shots) {
      const buf = readFileSync(resolve(root, "public", s.src.replace(/^\//, "")));
      // SOF0/SOF2 of a JPEG: marker, length, precision, height, width.
      const at = buf.findIndex((b, i) => b === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2));
      expect(s.sizes).toBe(`${buf.readUInt16BE(at + 7)}x${buf.readUInt16BE(at + 5)}`);
    }
  });

  it("is the manifest the HTML head points at (theme color matches)", () => {
    const html = readFileSync(resolve(root, "index.html"), "utf8");
    expect(html).toContain(`name="theme-color" content="${manifest.theme_color}"`);
    expect(html).toContain("<title>2V · Second Chance</title>");
    expect(html).not.toMatch(/Relevo/);
  });
});

describe("service worker routing", () => {
  type Matcher = (ctx: { url: URL; request: Request; sameOrigin: boolean }) => boolean;
  const ctx = (path: string, init: { method?: string; auth?: boolean; origin?: string } = {}) => {
    const url = new URL(path, init.origin ?? "http://localhost:8090");
    const headers = new Headers(init.auth ? { Authorization: "Bearer x" } : {});
    return { url, request: new Request(url, { method: init.method ?? "GET", headers }), sameOrigin: url.origin === "http://localhost:8090" };
  };
  const rule = (handler: string, path: string) =>
    runtimeCaching.find((r) => r.handler === handler && typeof r.urlPattern === "function" && (r.urlPattern as Matcher)(ctx(path)));
  const cachedByAny = (path: string, init?: Parameters<typeof ctx>[1]) =>
    runtimeCaching.some((r) => typeof r.urlPattern === "function" && (r.urlPattern as Matcher)(ctx(path, init)));

  it("caches listing photos cache-first: 300 entries, 30 days", () => {
    const r = rule("CacheFirst", "/media/items/foto-1-800.webp");
    expect(r?.options?.expiration).toMatchObject({ maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60 });
  });

  it("caches placeholders cache-first", () => {
    expect(rule("CacheFirst", "/media/placeholder/shirt-long.svg")).toBeDefined();
  });

  it("reads catalog and detail network-first with a short timeout", () => {
    for (const path of ["/api/items", "/api/items/00000000-0000-4000-8000-000000000001"]) {
      const r = rule("NetworkFirst", path);
      expect(r, path).toBeDefined();
      expect(r!.options?.networkTimeoutSeconds).toBeLessThanOrEqual(5);
    }
  });

  it("never caches authenticated or write traffic", () => {
    for (const path of ["/api/me/items", "/api/me/reservations", "/api/auth/me", "/api/auth/login"]) {
      expect(cachedByAny(path), path).toBe(false);
      expect(cachedByAny(path, { auth: true }), path).toBe(false);
    }
    expect(cachedByAny("/api/items", { method: "POST" })).toBe(false);
    expect(cachedByAny("/api/items/00000000-0000-4000-8000-000000000001", { method: "PATCH" })).toBe(false);
    expect(cachedByAny("/api/items/00000000-0000-4000-8000-000000000001/reserve", { method: "POST" })).toBe(false);
    // a request that carries a token can see private data (drafts, reservedByMe): it is not kept in a shared cache
    expect(catalogReadMatcher(ctx("/api/items/00000000-0000-4000-8000-000000000001", { auth: true }))).toBe(false);
  });
});
