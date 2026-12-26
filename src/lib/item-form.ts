import { z } from "zod";
import {
  CATEGORIES, COLOR_FAMILIES, CONDITIONS, FITS, OCCASIONS, SIZES, SLEEVES, TECH_FEATURES,
  type TechFeature,
} from "./domain";

/** Raw form state: everything is a string, as typed by the user. */
export interface ItemFormValues {
  title: string;
  description: string;
  category: string;
  brand: string;
  model: string;
  condition: string;
  price: string;
  originalPrice: string;
  city: string;
  imagePath: string;
  size: string;
  fit: string;
  color: string;
  material: string;
  occasion: string;
  sleeve: string;
  colorFamily: string;
  techFeatures: TechFeature[];
}

export const EMPTY_FORM: ItemFormValues = {
  title: "", description: "", category: "", brand: "", model: "", condition: "", price: "", originalPrice: "",
  city: "", imagePath: "", size: "", fit: "", color: "", material: "", occasion: "", sleeve: "", colorFamily: "",
  techFeatures: [],
};

export type FormErrors = Partial<Record<keyof ItemFormValues, string>>;

/** The JSON body the API takes (camelCase, prices in cents). */
export type ItemPayload = Record<string, unknown>;

export type FormResult =
  | { ok: true; payload: ItemPayload }
  | { ok: false; errors: FormErrors };

const PESOS = /^\d{1,9}(\.\d{1,2})?$/;

/** "1499.90" -> 149990. Returns null for anything that is not a positive amount with at most 2 decimals. */
export function pesosToCents(raw: string): number | null {
  const s = raw.trim();
  if (!PESOS.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return cents > 0 && cents <= 2_000_000_000 ? cents : null;
}

const text = (min: number, max: number, empty: string, long: string) =>
  z.string().trim().min(min, empty).max(max, long);

// Mirrors api/src/items/schemas.ts, with Spanish messages.
const baseSchema = z.object({
  title: text(3, 120, "Escribe un título de al menos 3 caracteres.", "El título admite máximo 120 caracteres."),
  description: z.string().trim().max(4000, "La descripción admite máximo 4000 caracteres."),
  category: z.enum(CATEGORIES, "Elige una categoría."),
  brand: text(1, 80, "Escribe la marca.", "La marca admite máximo 80 caracteres."),
  model: text(1, 80, "Escribe el modelo.", "El modelo admite máximo 80 caracteres."),
  condition: z.enum(CONDITIONS, "Elige el estado del artículo."),
  city: text(1, 80, "Escribe la ciudad.", "La ciudad admite máximo 80 caracteres."),
  imagePath: z.string().trim().max(300, "La ruta de la imagen admite máximo 300 caracteres."),
  material: z.string().trim().max(60, "El material admite máximo 60 caracteres."),
  color: z.string().trim().max(40, "El color admite máximo 40 caracteres."),
});

const CLOTHING_ENUMS = {
  size: z.enum(SIZES, "Elige la talla."),
  fit: z.enum(FITS, "Elige el corte."),
  occasion: z.enum(OCCASIONS, "Elige la ocasión."),
  sleeve: z.enum(SLEEVES, "Elige el tipo de manga."),
  colorFamily: z.enum(COLOR_FAMILIES, "Elige la familia de color."),
};

/** Free-text optional field: omitted when empty on create, sent as null on edit so the user can clear it. */
function optionalText(key: string, value: string, mode: "create" | "edit"): ItemPayload {
  if (value) return { [key]: value };
  return mode === "edit" ? { [key]: null } : {};
}

export function validateItemForm(v: ItemFormValues, mode: "create" | "edit"): FormResult {
  const errors: FormErrors = {};
  const base = baseSchema.safeParse(v);
  if (!base.success) {
    for (const issue of base.error.issues) {
      const key = issue.path[0] as keyof ItemFormValues;
      errors[key] ??= issue.message;
    }
  }

  const priceCents = pesosToCents(v.price);
  if (priceCents == null) errors.price = "Escribe un precio válido en pesos, por ejemplo 1500 o 1499.90.";

  let originalPriceCents: number | null = null;
  if (v.originalPrice.trim() !== "") {
    originalPriceCents = pesosToCents(v.originalPrice);
    if (originalPriceCents == null) errors.originalPrice = "Escribe un precio original válido en pesos o déjalo vacío.";
    else if (priceCents != null && originalPriceCents < priceCents) {
      errors.originalPrice = "El precio original no puede ser menor que el precio.";
    }
  }

  const clothing = v.category === "clothing";
  const clothingPayload: ItemPayload = {};
  if (clothing) {
    for (const key of Object.keys(CLOTHING_ENUMS) as Array<keyof typeof CLOTHING_ENUMS>) {
      const r = CLOTHING_ENUMS[key].safeParse(v[key]);
      if (r.success) clothingPayload[key] = r.data;
      else errors[key] = r.error.issues[0]?.message ?? "Valor no válido.";
    }
    if (v.color.trim() === "") errors.color = "Escribe el color.";
    if (v.material.trim() === "") errors.material = "Escribe el material.";
    clothingPayload.color = v.color.trim();
    clothingPayload.material = v.material.trim();
    clothingPayload.techFeatures = TECH_FEATURES.filter((t) => v.techFeatures.includes(t));
  }

  if (Object.keys(errors).length > 0 || !base.success || priceCents == null) return { ok: false, errors };

  const d = base.data;
  const payload: ItemPayload = {
    title: d.title,
    description: d.description,
    ...(mode === "create" ? { category: d.category } : {}),
    brand: d.brand,
    model: d.model,
    condition: d.condition,
    priceCents,
    originalPriceCents,
    city: d.city,
    ...(d.imagePath ? { imagePath: d.imagePath } : {}),
    // Free-form color/material are valid on any category; send them only when typed.
    ...(!clothing ? optionalText("color", d.color, mode) : {}),
    ...(!clothing ? optionalText("material", d.material, mode) : {}),
    ...clothingPayload,
  };
  return { ok: true, payload };
}
