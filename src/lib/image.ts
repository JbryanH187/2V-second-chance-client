import cutouts from "./cutouts.json";

const MEDIA = "/media/";

/** Pictures with no background (list from the approved prototype): they get the warm lamp behind them. */
const CUTOUTS = new Set<string>(cutouts as string[]);

export type ShotMode = "cut" | "full";

export interface ImageSources {
  src: string;
  srcSet?: string;
}

/** The only folders with photos, spelled plainly. */
const PHOTO = /^(items|uploads)\/[\w.-]+$/;

/**
 * Only photos are rendered. Drawn silhouettes (`placeholder/…`) and any path that could lead to one by another
 * spelling (`items/../placeholder/…`) get the typographic tile.
 */
export function hasPhoto(imagePath: string | null | undefined): imagePath is string {
  return !!imagePath && PHOTO.test(imagePath);
}

/** `items/atari-2600-1-800.webp` -> `atari-2600-1` (the key of the cut-out list and of the room colours). */
export function imageBase(imagePath: string): string {
  const file = imagePath.split("?")[0]!.split("/").pop() ?? "";
  return file.replace(/-(800|400)\.webp$/, "").replace(/\.[a-z0-9]+$/i, "");
}

/** How the photo is treated: cut-outs get the lamp, everything else the scene grade. */
export function shotMode(imagePath: string): ShotMode {
  return CUTOUTS.has(imageBase(imagePath)) ? "cut" : "full";
}

/**
 * imagePath is relative to /media/. Photos come as `items/x-800.webp` with a `-400` sibling;
 * `uploads/<uuid>.<ext>` has a single size.
 */
export function imageSources(imagePath: string | null | undefined): ImageSources | null {
  if (!hasPhoto(imagePath)) return null;
  const src = MEDIA + imagePath;
  const m = /^(.*)-800\.webp$/.exec(imagePath);
  if (!m) return { src };
  return { src, srcSet: `${MEDIA}${m[1]}-400.webp 400w, ${MEDIA}${m[1]}-800.webp 800w` };
}

/** Colour each picture lends to the room while it is on screen in the home rail (by image base name). */
const ROOM: Record<string, string> = {
  "leica-q2-1": "#2b2018",
  "atari-2600-1": "#3a281b",
  "clothing-jacket-1": "#33291c",
  "jbl-flip-4-1": "#40260f",
  "apple-airpods-max-1": "#33251b",
};
export const DEFAULT_ROOM = "#2b2018";

export function roomColor(imagePath: string | null | undefined): string {
  return (hasPhoto(imagePath) && ROOM[imageBase(imagePath)]) || DEFAULT_ROOM;
}
