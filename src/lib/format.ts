const mxn = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0,
});
const mxnCents = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const integer = new Intl.NumberFormat("es-MX");

/** 850000 -> "$8,500". Keeps cents only when they are not zero. */
export function formatPrice(cents: number): string {
  return cents % 100 === 0 ? mxn.format(cents / 100) : mxnCents.format(cents / 100);
}

export function formatCount(n: number): string {
  return integer.format(n);
}

/** "iPhone 11 256 GB · Como nuevo" -> "iPhone 11 256 GB"; other dots become commas. The condition is shown on its own. */
export function displayName(title: string): string {
  return title.replace(/ · (Como nuevo|Muy bueno|Bueno)$/, "").replace(/ · /g, ", ");
}
