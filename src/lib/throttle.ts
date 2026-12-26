import { ApiError } from "../api/client";

/** "unos segundos", "1 minuto"… for the Retry-After the API sent; a vague phrase when it did not say. */
export function waitPhrase(err: ApiError): string {
  const s = err.retryAfter;
  if (s == null) return "un momento";
  if (s < 60) return s === 1 ? "1 segundo" : `${s} segundos`;
  const minutes = Math.ceil(s / 60);
  return minutes === 1 ? "1 minuto" : `${minutes} minutos`;
}

export const isThrottled = (err: unknown): err is ApiError & { status: 429 } => err instanceof ApiError && err.isThrottled;

/** What each screen says when the API answers 429 (Spanish, tú). The wording tells the person it is only the pace. */
export const throttledText = {
  login: (err: ApiError) => `Hiciste demasiados intentos para entrar. Espera ${waitPhrase(err)} e inténtalo de nuevo.`,
  message: (err: ApiError) => `Mandaste muchos mensajes seguidos. Espera ${waitPhrase(err)} y toca para reintentar.`,
  proposal: (err: ApiError) => `Hiciste muchas propuestas seguidas. Espera ${waitPhrase(err)} e inténtalo de nuevo.`,
  listing: (err: ApiError) => `Estás publicando muy rápido. Espera ${waitPhrase(err)} e inténtalo de nuevo; tu anuncio no se pierde.`,
  photo: (err: ApiError) => `Subiste muchas fotos seguidas. Espera ${waitPhrase(err)} e inténtalo de nuevo.`,
  queued: (err: ApiError) => `Hay muchas peticiones seguidas. Se volverá a intentar solo; si tarda, espera ${waitPhrase(err)}.`,
};
