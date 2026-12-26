// Prepares a photo for upload: resized in the browser (longest side 1600), JPEG or WebP, under 4 MB.

export const MAX_SIDE = 1600;
export const MAX_BYTES = 4 * 1024 * 1024;
const QUALITIES = [0.86, 0.78, 0.7, 0.6, 0.5];

/** The size that fits `max` on its longest side, never enlarging. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export class PhotoError extends Error {
  constructor(readonly reason: "unreadable" | "too_big") {
    super(reason);
    this.name = "PhotoError";
  }
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    // "from-image" applies the EXIF orientation, so a phone photo is not saved sideways.
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** Resizes and re-encodes (WebP where the browser can write it, JPEG otherwise) until it is under 4 MB. */
export async function preparePhoto(file: Blob): Promise<Blob> {
  let decoded;
  try {
    decoded = await decode(file);
  } catch {
    throw new PhotoError("unreadable");
  }
  try {
    let { width, height } = fitWithin(decoded.width, decoded.height);
    for (let shrink = 0; shrink < 3; shrink++) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new PhotoError("unreadable");
      ctx.drawImage(decoded.source, 0, 0, width, height);
      for (const quality of QUALITIES) {
        const blob = (await toBlob(canvas, "image/webp", quality)) ?? (await toBlob(canvas, "image/jpeg", quality));
        if (!blob) throw new PhotoError("unreadable");
        if (blob.size <= MAX_BYTES) return blob;
      }
      width = Math.round(width * 0.75);
      height = Math.round(height * 0.75);
    }
    throw new PhotoError("too_big");
  } finally {
    decoded.close();
  }
}
