// Enums mirrored from the API (api/src/items/schemas.ts) with their Spanish labels.

export const CATEGORIES = ["phones", "laptops", "tablets", "consoles", "audio", "cameras", "wearables", "appliances", "clothing"] as const;
export const CONDITIONS = ["like_new", "very_good", "good"] as const;
export const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;
export const FITS = ["men", "women", "unisex"] as const;
export const OCCASIONS = ["sea", "trail", "ranch", "city"] as const;
export const SLEEVES = ["long", "short"] as const;
export const COLOR_FAMILIES = ["sea", "desert", "sunset", "neutral"] as const;
export const TECH_FEATURES = ["upf50", "vented", "quick_dry", "water_repellent"] as const;
export const SORTS = ["recent", "price_asc", "price_desc", "relevance"] as const;
export const STATUSES = ["draft", "published", "paused", "reserved", "sold"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Size = (typeof SIZES)[number];
export type Fit = (typeof FITS)[number];
export type Occasion = (typeof OCCASIONS)[number];
export type Sleeve = (typeof SLEEVES)[number];
export type ColorFamily = (typeof COLOR_FAMILIES)[number];
export type TechFeature = (typeof TECH_FEATURES)[number];
export type Sort = (typeof SORTS)[number];
export type ItemStatus = (typeof STATUSES)[number];

export const CONDITION_LABEL: Record<Condition, string> = {
  like_new: "Como nuevo",
  very_good: "Muy bueno",
  good: "Bueno",
};

export const CATEGORY_LABEL: Record<Category, string> = {
  phones: "Celulares",
  laptops: "Laptops",
  tablets: "Tablets",
  consoles: "Consolas",
  audio: "Audio",
  cameras: "Cámaras",
  wearables: "Relojes y wearables",
  appliances: "Hogar",
  clothing: "Ropa",
};

export const OCCASION_LABEL: Record<Occasion, string> = {
  sea: "Mar y pesca",
  trail: "Ruta y sierra",
  ranch: "Rancho y casual",
  city: "Ciudad",
};

export const SLEEVE_LABEL: Record<Sleeve, string> = { long: "Manga larga", short: "Manga corta" };

export const COLOR_FAMILY_LABEL: Record<ColorFamily, string> = {
  sea: "Mar de Cortés",
  desert: "Desierto y Sierra",
  sunset: "Atardecer",
  neutral: "Neutros",
};

/** Real garment colors (tools/catalog/clothing.json) per family; the swatches show the true hex. */
export const COLOR_FAMILY_SWATCHES: Record<ColorFamily, Array<{ name: string; hex: string }>> = {
  sea: [
    { name: "Azul marino", hex: "#1C3E64" },
    { name: "Cobalto", hex: "#025E91" },
    { name: "Azul cielo", hex: "#B1D4E6" },
    { name: "Verde pino", hex: "#143B38" },
  ],
  desert: [
    { name: "Verde oliva", hex: "#687036" },
    { name: "Khaki", hex: "#F2D1B9" },
    { name: "Café", hex: "#615545" },
  ],
  sunset: [
    { name: "Guinda", hex: "#840116" },
    { name: "Naranja", hex: "#F6873E" },
    { name: "Terracota", hex: "#D85C3A" },
  ],
  neutral: [
    { name: "Blanco hueso", hex: "#F6F4F1" },
    { name: "Gris plomo", hex: "#61646E" },
    { name: "Negro", hex: "#363435" },
  ],
};

/** The representative swatch used for a whole family in the filter list. */
export const COLOR_FAMILY_HEX: Record<ColorFamily, string> = {
  sea: "#025E91",
  desert: "#687036",
  sunset: "#840116",
  neutral: "#61646E",
};

const ALL_SWATCHES = Object.values(COLOR_FAMILY_SWATCHES).flat();
export function hexForColorName(name: string | null | undefined): string | null {
  if (!name) return null;
  return ALL_SWATCHES.find((c) => c.name.toLowerCase() === name.toLowerCase())?.hex ?? null;
}

export const FIT_LABEL: Record<Fit, string> = { men: "Hombre", women: "Mujer", unisex: "Unisex" };

export const TECH_LABEL: Record<TechFeature, string> = {
  upf50: "UPF 50+",
  vented: "Ventilación dorsal",
  quick_dry: "Secado rápido",
  water_repellent: "Repele agua",
};

export const STATUS_LABEL: Record<ItemStatus, string> = {
  draft: "Borrador",
  published: "A la venta",
  paused: "En pausa",
  reserved: "Apartado",
  sold: "Vendido",
};

export const SORT_LABEL: Record<Sort, string> = {
  recent: "Más recientes",
  price_asc: "Precio: de menor a mayor",
  price_desc: "Precio: de mayor a menor",
  relevance: "Más relevantes",
};

export const DEMO_CITIES = [
  "Culiacán", "Mazatlán", "Ciudad de México", "Guadalajara", "Monterrey", "La Paz",
  "Hermosillo", "Tijuana", "Puebla", "Querétaro", "Mérida",
] as const;

export function oneOf<T extends string>(list: readonly T[], value: string | null | undefined): T | null {
  return value != null && (list as readonly string[]).includes(value) ? (value as T) : null;
}

export function manyOf<T extends string>(list: readonly T[], raw: string | null | undefined): T[] {
  if (!raw) return [];
  const wanted = new Set(raw.split(","));
  return list.filter((v) => wanted.has(v));
}

export function label<T extends string>(map: Record<T, string>, key: string | null | undefined): string {
  if (key == null) return "";
  return (map as Record<string, string>)[key] ?? key;
}
