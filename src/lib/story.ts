const NOISE = [/^La(s)? foto/, /^Pregunta lo que/];
const COLOR_LEAD = /^(Color|[A-ZÁÉÍÓÚ][^.]*, color)/;

const sentences = (text: string) => text.split(/(?<=\.)\s+/).map((s) => s.trim()).filter(Boolean);

/**
 * What the page says after the seller's voice (the API's `excerpt`): the description without the photo notes,
 * without the colour-only opening line and without the sentence that is already quoted above.
 */
export function storyRest(description: string | null | undefined, excerpt: string | null | undefined): string {
  let parts = sentences(description ?? "").filter((s) => !NOISE.some((r) => r.test(s)));
  if (parts.length > 1 && COLOR_LEAD.test(parts[0]!)) parts = parts.slice(1);
  const lead = excerpt?.replace(/…$/, "").trim();
  if (lead) parts = parts.filter((s) => !s.startsWith(lead));
  return parts.join(" ");
}
