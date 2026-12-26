import { describe, expect, it } from "vitest";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import { persistQueryClientRestore, persistQueryClientSave } from "@tanstack/react-query-persist-client";
import { createPersistence } from "../src/offline/persistence";
import { LISTING_CREATE_KEY, registerListingMutations, type ListingVars } from "../src/offline/listing-queue";
import { setOnline, resetOnline } from "./offline-helpers";

const ok = <T,>(data: T) => ({ queryFn: () => Promise.resolve(data), staleTime: 0 });

async function seed(client: QueryClient) {
  await client.prefetchQuery({ queryKey: ["items", "search", "category=phones"], ...ok({ items: [] }) });
  await client.prefetchQuery({ queryKey: ["items", "detail", "abc", "anon"], ...ok({ id: "abc" }) });
  await client.prefetchQuery({ queryKey: ["items", "detail", "abc", "u-seller"], ...ok({ id: "abc" }) });
  await client.prefetchQuery({ queryKey: ["facets", "brands", null], ...ok({ brands: [] }) });
  await client.prefetchQuery({ queryKey: ["me", "u-seller", "items"], ...ok({ items: [] }) });
  await client.prefetchQuery({ queryKey: ["me", "edit", "abc"], ...ok({ id: "abc" }) });
  await client.prefetchQuery({ queryKey: ["auth", "me"], ...ok({ id: "u-seller" }) });
  await client.prefetchQuery({ queryKey: ["items", "search", "boom"], queryFn: () => Promise.reject(new Error("x")), retry: false });
}

describe("what the read cache persists", () => {
  it("keeps catalog, detail and facet queries and never auth or me queries (nor failed ones)", async () => {
    const client = new QueryClient();
    await seed(client);
    const { cache } = createPersistence();
    const keys = dehydrate(client, cache.dehydrateOptions).queries.map((q) => JSON.stringify(q.queryKey)).sort();
    expect(keys).toEqual(
      [
        '["facets","brands",null]',
        '["items","detail","abc","anon"]',
        '["items","detail","abc","u-seller"]',
        '["items","search","category=phones"]',
      ].sort(),
    );
  });

  it("uses a 24 h max age and the app version as buster", () => {
    const { cache } = createPersistence({ buster: "9.9.9" });
    expect(cache.maxAge).toBe(24 * 60 * 60 * 1000);
    expect(cache.buster).toBe("9.9.9");
  });

  it("drops the cache when the buster changes but keeps the offline queue", async () => {
    resetOnline();
    const before = new QueryClient();
    registerListingMutations(before);
    await seed(before); // while online: offline, a prefetch would just pause
    setOnline(false, { fire: false });
    const vars: ListingVars = {
      kind: "create", userId: "u-seller", idempotencyKey: "11111111-1111-4111-8111-111111111111", payload: { title: "Camisa" },
      title: "Camisa", background: true, queuedAt: 1,
    };
    before.getMutationCache().build(before, { mutationKey: LISTING_CREATE_KEY }).execute(vars).catch(() => {});
    await new Promise((r) => setTimeout(r, 0));

    const v1 = createPersistence({ buster: "v1", throttleTime: 0 });
    await persistQueryClientSave({ queryClient: before, persister: v1.cache.persister, buster: "v1", dehydrateOptions: v1.cache.dehydrateOptions });
    await persistQueryClientSave({ queryClient: before, persister: v1.queue.persister, buster: v1.queue.buster, dehydrateOptions: v1.queue.dehydrateOptions });

    const v2 = createPersistence({ buster: "v2", throttleTime: 0 });
    const after = new QueryClient();
    registerListingMutations(after);
    await persistQueryClientRestore({ queryClient: after, persister: v2.cache.persister, buster: v2.cache.buster!, maxAge: v2.cache.maxAge! });
    await persistQueryClientRestore({ queryClient: after, persister: v2.queue.persister, buster: v2.queue.buster!, maxAge: v2.queue.maxAge! });

    expect(after.getQueryCache().getAll()).toHaveLength(0);
    const restored = after.getMutationCache().getAll();
    expect(restored).toHaveLength(1);
    expect((restored[0]!.state.variables as ListingVars).idempotencyKey).toBe("11111111-1111-4111-8111-111111111111");
    resetOnline();
  });

  it("queues only background listing mutations that are still pending", async () => {
    resetOnline();
    setOnline(false, { fire: false });
    const client = new QueryClient();
    registerListingMutations(client);
    const base: ListingVars = {
      kind: "create", userId: "u", idempotencyKey: "a", payload: {}, title: "t", background: true, queuedAt: 1,
    };
    const cache = client.getMutationCache();
    cache.build(client, { mutationKey: LISTING_CREATE_KEY }).execute(base).catch(() => {});
    cache.build(client, { mutationKey: LISTING_CREATE_KEY }).execute({ ...base, idempotencyKey: "b", background: false }).catch(() => {});
    cache.build(client, { mutationKey: ["something", "else"], mutationFn: () => Promise.resolve(1) }).execute({}).catch(() => {});
    await new Promise((r) => setTimeout(r, 0));
    const { queue } = createPersistence();
    const state = dehydrate(client, queue.dehydrateOptions);
    expect(state.queries).toHaveLength(0);
    expect(state.mutations.map((m) => (m.state.variables as ListingVars).idempotencyKey)).toEqual(["a"]);
    resetOnline();
  });
});

describe("private details never reach disk", () => {
  const persisted = async (data: unknown) => {
    const client = new QueryClient();
    await client.prefetchQuery({ queryKey: ["items", "detail", "abc", "u-seller"], ...ok(data) });
    const { cache } = createPersistence();
    return dehydrate(client, cache.dehydrateOptions).queries.length === 1;
  };

  it.each([
    ["draft", { id: "abc", status: "draft" }],
    ["paused", { id: "abc", status: "paused" }],
    ["reservedBy", { id: "abc", status: "reserved", reservedBy: "u-buyer" }],
    ["reservedByMe", { id: "abc", status: "reserved", reservedByMe: true }],
  ])("does not persist a %s detail", async (_n, data) => {
    expect(await persisted(data)).toBe(false);
  });

  it.each([
    ["published", { id: "abc", status: "published", reservedByMe: false }],
    ["reserved by someone else", { id: "abc", status: "reserved" }],
    ["sold", { id: "abc", status: "sold" }],
  ])("keeps a public %s detail", async (_n, data) => {
    expect(await persisted(data)).toBe(true);
  });
});
