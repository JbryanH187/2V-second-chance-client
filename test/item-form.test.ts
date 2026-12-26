import { describe, expect, it } from "vitest";
import { EMPTY_FORM, pesosToCents, validateItemForm, type ItemFormValues } from "../src/lib/item-form";

const base: ItemFormValues = {
  ...EMPTY_FORM,
  title: "iPhone 13 128 GB",
  category: "phones",
  brand: "Apple",
  model: "iPhone 13",
  condition: "very_good",
  price: "8500",
  city: "Culiacán",
};

const clothing: ItemFormValues = {
  ...base,
  title: "Camisa de lino",
  category: "clothing",
  brand: "Columbia",
  model: "PFG",
  size: "M",
  fit: "men",
  color: "Azul marino",
  material: "Lino",
  occasion: "sea",
  sleeve: "long",
  colorFamily: "sea",
};

describe("pesosToCents", () => {
  it("converts pesos to integer cents", () => {
    expect(pesosToCents("8500")).toBe(850000);
    expect(pesosToCents("19.99")).toBe(1999);
    expect(pesosToCents("1299.5")).toBe(129950);
    expect(pesosToCents(" 10 ")).toBe(1000);
  });
  it("rejects text, negatives, zero and more than two decimals", () => {
    for (const bad of ["", "abc", "-5", "0", "1.234", "1e3"]) expect(pesosToCents(bad), bad).toBeNull();
  });
});

describe("validateItemForm", () => {
  it("builds the API payload with prices in cents and no clothing fields for electronics", () => {
    const r = validateItemForm({ ...base, originalPrice: "11999.90", description: " Pantalla sin rayones " }, "create");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload).toEqual({
      title: "iPhone 13 128 GB",
      description: "Pantalla sin rayones",
      category: "phones",
      brand: "Apple",
      model: "iPhone 13",
      condition: "very_good",
      priceCents: 850000,
      originalPriceCents: 1199990,
      city: "Culiacán",
    });
  });

  it("sends originalPriceCents null when the field is empty", () => {
    const r = validateItemForm(base, "create");
    expect(r.ok && r.payload.originalPriceCents).toBeNull();
  });

  it("reports Spanish errors per field", () => {
    const r = validateItemForm({ ...EMPTY_FORM }, "create");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.title).toBe("Escribe un título de al menos 3 caracteres.");
    expect(r.errors.category).toBe("Elige una categoría.");
    expect(r.errors.brand).toBe("Escribe la marca.");
    expect(r.errors.model).toBe("Escribe el modelo.");
    expect(r.errors.condition).toBe("Elige el estado del artículo.");
    expect(r.errors.price).toBe("Escribe un precio válido en pesos, por ejemplo 1500 o 1499.90.");
    expect(r.errors.city).toBe("Escribe la ciudad.");
  });

  it("requires the clothing fields for Ropa", () => {
    const r = validateItemForm({ ...clothing, size: "", fit: "", color: "", material: "", occasion: "", sleeve: "", colorFamily: "" }, "create");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.errors).sort()).toEqual(["color", "colorFamily", "fit", "material", "occasion", "size", "sleeve"]);
    expect(r.errors.size).toBe("Elige la talla.");
    expect(r.errors.sleeve).toBe("Elige el tipo de manga.");
  });

  it("includes the clothing fields and tech features in the payload for Ropa", () => {
    const r = validateItemForm({ ...clothing, techFeatures: ["upf50", "vented"] }, "create");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload).toMatchObject({
      category: "clothing",
      size: "M",
      fit: "men",
      color: "Azul marino",
      material: "Lino",
      occasion: "sea",
      sleeve: "long",
      colorFamily: "sea",
      techFeatures: ["upf50", "vented"],
    });
  });

  it("drops clothing fields typed before switching to another category", () => {
    const r = validateItemForm({ ...base, size: "M", sleeve: "long", techFeatures: ["upf50"] }, "create");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload).not.toHaveProperty("size");
    expect(r.payload).not.toHaveProperty("sleeve");
    expect(r.payload).not.toHaveProperty("techFeatures");
  });

  it("rejects an original price lower than the price", () => {
    const r = validateItemForm({ ...base, originalPrice: "100" }, "create");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.originalPrice).toBe("El precio original no puede ser menor que el precio.");
  });

  it("enforces the API length limits", () => {
    const r = validateItemForm({ ...base, title: "x".repeat(121), description: "y".repeat(4001), brand: "b".repeat(81) }, "create");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.title).toBe("El título admite máximo 120 caracteres.");
    expect(r.errors.description).toBe("La descripción admite máximo 4000 caracteres.");
    expect(r.errors.brand).toBe("La marca admite máximo 80 caracteres.");
  });

  it("omits category from the payload when editing (it is not patchable)", () => {
    const r = validateItemForm(base, "edit");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload).not.toHaveProperty("category");
  });
});
