import type { Category } from "./domain";

/** "Lo más conocido" per category. Every name must have results in the demo catalogue. Categories not listed show none. */
export const KNOWN_NAMES: Partial<Record<Category, string[]>> = {
  consoles: ["PlayStation 5", "Nintendo Switch", "Xbox", "PlayStation 4", "Wii U"],
  phones: ["iPhone 14", "Galaxy S23", "Pixel 8", "iPhone 13"],
  laptops: ["MacBook Air", "ThinkPad", "Surface Book"],
  cameras: ["Fujifilm", "Canon", "Nikon", "Leica"],
  audio: ["AirPods", "Bose", "JBL", "Sennheiser"],
  clothing: ["Mezclilla", "Chamarra", "Franela", "Oxford"],
};

/** The order and wording of the category list (the six of the prototype, then the rest). */
export const CATEGORY_ORDER: Category[] = [
  "clothing", "phones", "laptops", "cameras", "audio", "consoles", "tablets", "wearables", "appliances",
];
