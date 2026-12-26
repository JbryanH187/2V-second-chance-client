import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { onlineManager, useMutation } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import type { ItemDetail } from "../api/types";
import { useUser } from "../auth/session";
import { LISTING_CREATE_KEY, LISTING_EDIT_KEY, type ListingVars } from "../offline/listing-queue";
import { throttledText } from "../lib/throttle";
import { EMPTY_FORM, type FormErrors, type ItemFormValues } from "../lib/item-form";

export const VERSION_CONFLICT_MESSAGE = "Alguien editó este anuncio; recarga para ver la versión actual";

/** API field names -> form field names (the form works in pesos, the API in cents). */
const API_TO_FORM: Record<string, keyof ItemFormValues> = { priceCents: "price", originalPriceCents: "originalPrice" };

export function apiErrorsToForm(err: ApiError): FormErrors {
  const out: FormErrors = {};
  for (const d of err.details) {
    const field = (API_TO_FORM[d.path] ?? d.path) as keyof ItemFormValues;
    if (field in EMPTY_FORM) out[field] ??= `Revisa este campo (${d.message}).`;
  }
  return out;
}

export interface Banner {
  text: string;
  conflict?: boolean;
}

interface Options {
  mode: "create" | "edit";
  /** The listing being edited: its id and version travel with the request (If-Match). */
  item?: ItemDetail;
  onFieldErrors?: (errors: FormErrors) => void;
  /** Extra text for the next screen when the listing was queued (for example "sent without a photo"). */
  queuedNote?: () => string | undefined;
}

/**
 * Sends a validated create/edit payload through the offline queue: online it waits for the answer, offline (or when
 * the connection drops mid-request) it is queued with the same Idempotency-Key. Shared by "Vender" and the edit form.
 */
export function useListingSubmit({ mode, item, onFieldErrors, queuedNote }: Options) {
  const navigate = useNavigate();
  const user = useUser();
  const queue = useMutation<ItemDetail, Error, ListingVars>({ mutationKey: mode === "create" ? LISTING_CREATE_KEY : LISTING_EDIT_KEY });
  const [banner, setBanner] = useState<Banner | null>(null);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  // One Idempotency-Key per logical submission: a retry of the same payload reuses it, a changed payload gets a new one.
  const lastTry = useRef<{ fingerprint: string; id: string } | null>(null);

  const idempotencyFor = (payload: Record<string, unknown>): string => {
    const fingerprint = JSON.stringify(payload);
    if (lastTry.current?.fingerprint !== fingerprint) lastTry.current = { fingerprint, id: crypto.randomUUID() };
    return lastTry.current.id;
  };

  const offline = () => !navigator.onLine || !onlineManager.isOnline();

  /**
   * Runs the whole submission (upload the photo, then save) at most once at a time. The lock is a ref because two taps
   * can arrive before React paints the disabled button; `pending` is what the button shows, from the first instant.
   */
  const once = async (job: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    try {
      await job();
    } finally {
      running.current = false;
      setPending(false);
    }
  };

  const submit = async (payload: Record<string, unknown>) => {
    setBanner(null);
    // The Idempotency-Key is generated here, when the user submits, and travels in the mutation variables
    // (so does the If-Match version of an edit): whenever and however often it is sent, it is the same request.
    const base = {
      userId: user?.id ?? "",
      idempotencyKey: idempotencyFor(payload),
      payload,
      title: typeof payload.title === "string" && payload.title ? payload.title : (item?.title ?? "Anuncio"),
      queuedAt: Date.now(),
    };
    const vars = (background: boolean): ListingVars =>
      mode === "create"
        ? { ...base, kind: "create", background }
        : { ...base, kind: "edit", itemId: item!.id, version: item!.version, background };

    // No network: the mutation pauses, is written to IndexedDB, and is sent when the connection is back.
    const enqueue = () => {
      queue.mutateAsync(vars(true)).catch(() => undefined); // its outcome is reported by the queue (Pendientes), not by this form
      lastTry.current = null;
      const note = queuedNote?.();
      void navigate("/mis-anuncios", { state: { queued: true, ...(note ? { note } : {}) } });
    };

    if (offline()) return enqueue();

    try {
      const saved = await queue.mutateAsync(vars(false));
      lastTry.current = null;
      void navigate("/mis-anuncios", { state: { saved: saved.title } });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409 && err.code === "version_conflict") {
          setBanner({ text: VERSION_CONFLICT_MESSAGE, conflict: true });
        } else if (err.status === 409 && err.code === "invalid_state") {
          setBanner({ text: "Este anuncio ya no se puede editar porque cambió de estado (por ejemplo, alguien lo apartó)." });
        } else if (err.status === 400 && err.code === "validation_error") {
          onFieldErrors?.(apiErrorsToForm(err));
          setBanner({ text: "Revisa los campos marcados." });
        } else if (err.isThrottled) {
          // Nothing is wrong with the listing. The key stays (lastTry), so tapping again sends the very same request.
          setBanner({ text: throttledText.listing(err) });
        } else if (err.isNetwork) {
          // The connection dropped mid-request: it may or may not have arrived. Queue it with the same Idempotency-Key.
          enqueue();
        } else if (err.status === 401) {
          /* session handler redirects to /entrar */
        } else if (err.status === 403 || err.status === 404) {
          setBanner({ text: "No tienes permiso para modificar este anuncio o ya no existe." });
        } else {
          setBanner({ text: "No pudimos guardar el anuncio. Inténtalo de nuevo." });
        }
      } else {
        setBanner({ text: "No pudimos guardar el anuncio. Inténtalo de nuevo." });
      }
    }
  };

  return { submit, once, pending, banner, setBanner, offline };
}
