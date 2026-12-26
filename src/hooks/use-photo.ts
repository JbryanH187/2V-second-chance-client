import { useCallback, useEffect, useRef, useState } from "react";
import { uploadPhoto } from "../api/items";
import { ApiError } from "../api/client";
import { PhotoError, preparePhoto } from "../lib/photo";
import { isThrottled, throttledText } from "../lib/throttle";

export const PHOTO_ACCEPT = "image/*";

/** Why a photo could not be used, in words for the person (never the status code). */
export function photoErrorMessage(err: unknown): string {
  if (err instanceof PhotoError) {
    return err.reason === "too_big"
      ? "La foto pesa demasiado, incluso reducida. Prueba con otra."
      : "No pudimos leer esa foto. Prueba con otra.";
  }
  if (isThrottled(err)) return throttledText.photo(err);
  if (err instanceof ApiError && err.status === 415) return "Ese formato no sirve. Usa una foto JPG, PNG o WebP.";
  if (err instanceof ApiError && err.status === 413) return "La foto pesa más de 4 MB. Prueba con otra.";
  return "No pudimos subir la foto. Inténtalo de nuevo.";
}

/**
 * The photo of a listing: chosen here, shown from a local preview, resized and uploaded only when the listing is
 * sent. Held in memory: nothing about it is written to disk (a draft never leaves the screen).
 */
export function usePhoto() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const sent = useRef<{ file: File; path: Promise<string> } | null>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  /** Resizes and uploads once per chosen file (a retry after a later failure reuses the path). Null when there is none. */
  const upload = useCallback(async (): Promise<string | null> => {
    if (!file) return null;
    // The promise is what is remembered, not its result: a second call while the first is on its way gets the same
    // photo, so the listing keeps one path and with it one Idempotency-Key. A failure is forgotten, to try again.
    if (sent.current?.file !== file) {
      const path = preparePhoto(file).then(uploadPhoto).then((r) => r.imagePath);
      sent.current = { file, path };
      path.catch(() => {
        if (sent.current?.path === path) sent.current = null;
      });
    }
    return sent.current.path;
  }, [file]);

  return { file, preview, choose: setFile, upload };
}
