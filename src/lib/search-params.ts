import {
  CATEGORIES, COLOR_FAMILIES, CONDITIONS, FITS, OCCASIONS, SIZES, SLEEVES, SORTS, TECH_FEATURES,
  manyOf, oneOf,
  type Category, type ColorFamily, type Condition, type Fit, type Occasion, type Size, type Sleeve, type Sort,
  type TechFeature,
} from "./domain";

/** The longest query the API accepts: more than that is a 400, so it never leaves the browser. */
export const MAX_QUERY = 100;

/** Everything the catalog shows is a function of this object, and this object is a function of the URL. */
export interface SearchState {
  q: string;
  category: Category | null;
  condition: Condition[];
  brand: string[];
  city: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  size: Size[];
  fit: Fit[];
  sleeve: Sleeve[];
  occasion: Occasion[];
  colorFamily: ColorFamily[];
  techFeatures: TechFeature[];
  sort: Sort | null;
}

export const EMPTY_SEARCH: SearchState = {
  q: "",
  category: null,
  condition: [],
  brand: [],
  city: null,
  minPrice: null,
  maxPrice: null,
  size: [],
  fit: [],
  sleeve: [],
  occasion: [],
  colorFamily: [],
  techFeatures: [],
  sort: null,
};

export const CLOTHING_KEYS = ["size", "fit", "sleeve", "occasion", "colorFamily", "techFeatures"] as const;
export type ClothingKey = (typeof CLOTHING_KEYS)[number];

function peso(raw: string | null): number | null {
  if (raw == null || !/^\d{1,9}$/.test(raw)) return null;
  return Number(raw);
}

function strings(raw: string | null): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
}

export function parseSearch(params: URLSearchParams): SearchState {
  const q = (params.get("q") ?? "").trim().slice(0, MAX_QUERY).trim();
  const category = oneOf(CATEGORIES, params.get("category"));
  const clothing = category === "clothing";
  let minPrice = peso(params.get("minPrice"));
  let maxPrice = peso(params.get("maxPrice"));
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) maxPrice = null;
  const sort = oneOf(SORTS, params.get("sort"));
  return {
    q,
    category,
    condition: manyOf(CONDITIONS, params.get("condition")),
    brand: strings(params.get("brand")),
    city: params.get("city")?.trim() || null,
    minPrice,
    maxPrice,
    size: clothing ? manyOf(SIZES, params.get("size")) : [],
    fit: clothing ? manyOf(FITS, params.get("fit")) : [],
    sleeve: clothing ? manyOf(SLEEVES, params.get("sleeve")) : [],
    occasion: clothing ? manyOf(OCCASIONS, params.get("occasion")) : [],
    colorFamily: clothing ? manyOf(COLOR_FAMILIES, params.get("colorFamily")) : [],
    techFeatures: clothing ? manyOf(TECH_FEATURES, params.get("techFeatures")) : [],
    sort: sort === "relevance" && !q ? null : sort,
  };
}

/** Stable key order so equal states always produce the same URL (and the same cache key). */
export function serializeSearch(state: SearchState): URLSearchParams {
  const out = new URLSearchParams();
  const clothing = state.category === "clothing";
  const put = (key: string, value: string | number | null | readonly string[]) => {
    if (value == null) return;
    if (Array.isArray(value)) {
      if (value.length) out.set(key, value.join(","));
      return;
    }
    if (value !== "") out.set(key, String(value));
  };
  put("q", state.q.trim());
  put("category", state.category);
  put("condition", state.condition);
  put("brand", state.brand);
  put("city", state.city);
  put("minPrice", state.minPrice);
  put("maxPrice", state.maxPrice);
  if (clothing) for (const key of CLOTHING_KEYS) put(key, state[key]);
  put("sort", state.sort);
  return out;
}

export function effectiveSort(state: SearchState): Sort {
  return state.sort ?? (state.q ? "relevance" : "recent");
}

/** Query string for GET /api/items. Prices stay in pesos (the API converts). */
export function toApiParams(state: SearchState, page: { limit: number; cursor?: string | null }): URLSearchParams {
  const out = serializeSearch(state);
  out.set("sort", effectiveSort(state));
  out.set("limit", String(page.limit));
  if (page.cursor) out.set("cursor", page.cursor);
  return out;
}

/** Filter groups currently applied (query text and sort are not filters). Used for the "Filtros (n)" badge. */
export function countActiveFilters(state: SearchState): number {
  let n = 0;
  if (state.category === "clothing") for (const key of CLOTHING_KEYS) if (state[key].length) n++;
  if (state.condition.length) n++;
  if (state.brand.length) n++;
  if (state.city) n++;
  if (state.minPrice != null || state.maxPrice != null) n++;
  return n;
}
