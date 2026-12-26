import { describe, expect, it } from "vitest";
import {
  EMPTY_SEARCH,
  countActiveFilters,
  parseSearch,
  serializeSearch,
  toApiParams,
} from "../src/lib/search-params";

const parse = (qs: string) => parseSearch(new URLSearchParams(qs));

describe("parseSearch (URL -> filters)", () => {
  it("returns the empty state for an empty query string", () => {
    expect(parse("")).toEqual(EMPTY_SEARCH);
  });

  it("hydrates every general filter", () => {
    const s = parse(
      "q=iphone&category=phones&condition=like_new,good&brand=Apple,Samsung&city=Culiac%C3%A1n&minPrice=1000&maxPrice=5000&sort=price_asc",
    );
    expect(s.q).toBe("iphone");
    expect(s.category).toBe("phones");
    expect(s.condition).toEqual(["like_new", "good"]);
    expect(s.brand).toEqual(["Apple", "Samsung"]);
    expect(s.city).toBe("Culiacán");
    expect(s.minPrice).toBe(1000);
    expect(s.maxPrice).toBe(5000);
    expect(s.sort).toBe("price_asc");
  });

  it("hydrates the clothing filters when the category is clothing", () => {
    const s = parse(
      "category=clothing&size=M,L&fit=men&sleeve=long&occasion=sea,trail&colorFamily=sea&techFeatures=upf50,vented",
    );
    expect(s.size).toEqual(["M", "L"]);
    expect(s.fit).toEqual(["men"]);
    expect(s.sleeve).toEqual(["long"]);
    expect(s.occasion).toEqual(["sea", "trail"]);
    expect(s.colorFamily).toEqual(["sea"]);
    expect(s.techFeatures).toEqual(["upf50", "vented"]);
  });

  it("ignores clothing filters unless the category is clothing", () => {
    for (const qs of ["size=M&sleeve=long", "category=phones&size=M&colorFamily=sea&techFeatures=upf50"]) {
      const s = parse(qs);
      expect(s.size).toEqual([]);
      expect(s.sleeve).toEqual([]);
      expect(s.colorFamily).toEqual([]);
      expect(s.techFeatures).toEqual([]);
    }
  });

  it("drops unknown enum values, bad numbers and a relevance sort without a query", () => {
    const s = parse("category=bogus&condition=mint,good&minPrice=abc&maxPrice=-4&sort=relevance");
    expect(s.category).toBeNull();
    expect(s.condition).toEqual(["good"]);
    expect(s.minPrice).toBeNull();
    expect(s.maxPrice).toBeNull();
    expect(s.sort).toBeNull();
  });

  it("keeps relevance when there is a query", () => {
    expect(parse("q=samsung&sort=relevance").sort).toBe("relevance");
  });

  it("trims the query text", () => {
    expect(parse("q=%20%20iphone%20").q).toBe("iphone");
  });
});

describe("serializeSearch (filters -> URL)", () => {
  it("omits empty values", () => {
    expect(serializeSearch(EMPTY_SEARCH).toString()).toBe("");
  });

  it("round-trips a full clothing search with a stable key order", () => {
    const qs =
      "q=camisa&category=clothing&condition=like_new&brand=Columbia&city=Mazatl%C3%A1n&minPrice=100&maxPrice=900&size=M&fit=men&sleeve=long&occasion=sea&colorFamily=sea&techFeatures=upf50&sort=price_desc";
    expect(serializeSearch(parse(qs)).toString()).toBe(qs);
  });

  it("never writes clothing filters for another category", () => {
    const state = { ...EMPTY_SEARCH, category: "phones" as const, size: ["M" as const], techFeatures: ["upf50" as const] };
    expect(serializeSearch(state).toString()).toBe("category=phones");
  });

  it("joins multiple values with commas", () => {
    const state = { ...EMPTY_SEARCH, condition: ["like_new" as const, "good" as const] };
    expect(serializeSearch(state).get("condition")).toBe("like_new,good");
  });
});

describe("toApiParams", () => {
  it("adds limit and cursor to the same filter keys the API expects (prices in pesos)", () => {
    const state = parse("q=iphone&category=phones&minPrice=1000&maxPrice=5000&sort=recent");
    const api = toApiParams(state, { limit: 24, cursor: "abc" });
    expect(Object.fromEntries(api)).toEqual({
      q: "iphone",
      category: "phones",
      minPrice: "1000",
      maxPrice: "5000",
      sort: "recent",
      limit: "24",
      cursor: "abc",
    });
  });

  it("omits cursor on the first page", () => {
    expect(toApiParams(EMPTY_SEARCH, { limit: 24 }).has("cursor")).toBe(false);
  });
});

describe("countActiveFilters", () => {
  it("counts filter groups, not the query or the sort", () => {
    expect(countActiveFilters(EMPTY_SEARCH)).toBe(0);
    expect(countActiveFilters(parse("q=a&sort=price_asc"))).toBe(0);
    expect(countActiveFilters(parse("condition=good,like_new&minPrice=10&maxPrice=20&city=La%20Paz"))).toBe(3);
    expect(countActiveFilters(parse("category=clothing&size=M&sleeve=long"))).toBe(2);
  });
});
