import { useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchItem } from "../api/items";
import { queryKeys } from "../api/queries";
import type { ItemDetail } from "../api/types";
import { useUser } from "../auth/session";
import { Field } from "../components/Field";
import { ErrorText } from "../components/ErrorText";
import { Icon } from "../components/Icon";
import { Shot } from "../components/Shot";
import { useListingSubmit, VERSION_CONFLICT_MESSAGE } from "../hooks/use-listing-submit";
import { PHOTO_ACCEPT, photoErrorMessage, usePhoto } from "../hooks/use-photo";
import { ApiError } from "../api/client";
import { displayName } from "../lib/format";
import { hasPhoto } from "../lib/image";
import {
  CATEGORIES, CATEGORY_LABEL, COLOR_FAMILIES, COLOR_FAMILY_LABEL, CONDITIONS, CONDITION_LABEL, FITS, FIT_LABEL,
  OCCASIONS, OCCASION_LABEL, SIZES, SLEEVES, SLEEVE_LABEL, TECH_FEATURES, TECH_LABEL, type TechFeature,
} from "../lib/domain";
import { validateItemForm, type FormErrors, type ItemFormValues } from "../lib/item-form";
import "../styles/sell.css";

export { VERSION_CONFLICT_MESSAGE };

export const NO_PHOTO_NOTE_EDIT = "Se guardó sin la foto nueva: sin conexión no se puede subir. Cámbiala después, editando el anuncio.";

function centsToPesos(cents: number | null | undefined): string {
  if (cents == null) return "";
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export function toFormValues(item: ItemDetail): ItemFormValues {
  return {
    title: item.title,
    description: item.description ?? "",
    category: item.category,
    brand: item.brand,
    model: item.model,
    condition: item.condition,
    price: centsToPesos(item.priceCents),
    originalPrice: centsToPesos(item.originalPriceCents),
    city: item.city,
    imagePath: item.imagePath ?? "",
    size: item.size ?? "",
    fit: item.fit ?? "",
    color: item.color ?? "",
    material: item.material ?? "",
    occasion: item.occasion ?? "",
    sleeve: item.sleeve ?? "",
    colorFamily: item.colorFamily ?? "",
    techFeatures: item.techFeatures ?? [],
  };
}

interface FormProps {
  initial: ItemFormValues;
  item: ItemDetail;
  onReload: () => void;
}

/** Editing keeps one full form (the questions of "Vender" are for telling a story from scratch). */
function ItemForm({ initial, item, onReload }: FormProps) {
  const [values, setValues] = useState<ItemFormValues>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const photo = usePhoto();

  const focusFirstError = (errs: FormErrors) => {
    const first = Object.keys(errs).find((k) => errs[k as keyof ItemFormValues]);
    if (!first) return;
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus());
  };

  const listing = useListingSubmit({
    mode: "edit",
    item,
    onFieldErrors: (errs) => {
      setErrors(errs);
      focusFirstError(errs);
    },
    queuedNote: () => (photo.file ? NO_PHOTO_NOTE_EDIT : undefined),
  });
  const banner = listing.banner;

  const set = <K extends keyof ItemFormValues>(key: K, value: ItemFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = async () => {
    const result = validateItemForm(values, "edit");
    if (!result.ok) {
      setErrors(result.errors);
      focusFirstError(result.errors);
      return;
    }
    setErrors({});
    // The picture travels only when it changed: the new photo is uploaded now, and its path is what gets saved.
    const { imagePath: _current, ...payload } = result.payload;
    if (photo.file && !listing.offline()) {
      try {
        const imagePath = await photo.upload();
        if (imagePath) payload.imagePath = imagePath;
      } catch (err) {
        // Connection lost on the way: it is saved without the new photo, like any offline save.
        if (!(err instanceof ApiError && err.isNetwork)) {
          listing.setBanner({ text: photoErrorMessage(err) });
          return;
        }
      }
    }
    await listing.submit(payload);
  };

  const clothing = values.category === "clothing";
  const busy = listing.pending;
  const had = hasPhoto(item.imagePath);
  const photoLabel = had ? "Cambiar foto" : "Agregar foto";

  return (
    <form
      ref={formRef}
      className="edit"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void listing.once(submit);
      }}
    >
      {banner ? (
        <div role="alert">
          <p className="msg">{banner.text}</p>
          {banner.conflict ? <button type="button" className="link" onClick={onReload}>Recargar anuncio</button> : null}
        </div>
      ) : null}
      <p className="field__hint">Los campos con * son obligatorios.</p>

      <fieldset>
        <legend>La foto</legend>
        <div className="pic pic--edit">
          <div className="pic__shot">
            {photo.preview ? (
              <img src={photo.preview} alt="Tu foto" />
            ) : (
              <Shot path={item.imagePath} alt="Foto actual" name={displayName(item.title)} big />
            )}
          </div>
          <span className="pic__cta">
            <Icon name="camera" />
            {photoLabel}
          </span>
          <input type="file" accept={PHOTO_ACCEPT} aria-label={photoLabel} onChange={(e) => photo.choose(e.target.files?.[0] ?? null)} />
        </div>
        <p className="field__hint">La foto nueva se sube al guardar.</p>
      </fieldset>

      <fieldset>
        <legend>El artículo</legend>
        <Field name="title" label="Título" required error={errors.title}>
          {(p) => <input {...p} className="fi" value={values.title} maxLength={140} onChange={(e) => set("title", e.target.value)} />}
        </Field>
        <Field name="category" label="Categoría" required error={errors.category} hint="La categoría no se puede cambiar al editar.">
          {(p) => (
            <select {...p} className="fi" value={values.category} disabled onChange={(e) => set("category", e.target.value)}>
              <option value="">Elige una categoría</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
              ))}
            </select>
          )}
        </Field>
        <div className="row2">
          <Field name="brand" label="Marca" required error={errors.brand}>
            {(p) => <input {...p} className="fi" value={values.brand} onChange={(e) => set("brand", e.target.value)} />}
          </Field>
          <Field name="model" label="Modelo" required error={errors.model}>
            {(p) => <input {...p} className="fi" value={values.model} onChange={(e) => set("model", e.target.value)} />}
          </Field>
        </div>
        <Field name="condition" label="Estado" required error={errors.condition}>
          {(p) => (
            <select {...p} className="fi" value={values.condition} onChange={(e) => set("condition", e.target.value)}>
              <option value="">Elige el estado</option>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>{CONDITION_LABEL[c]}</option>
              ))}
            </select>
          )}
        </Field>
        <Field name="description" label="Su historia" error={errors.description} hint="Cuéntalo como lo viviste: «Dos temporadas de pesca», no «estado: usado».">
          {(p) => <textarea {...p} className="fi" rows={4} value={values.description} onChange={(e) => set("description", e.target.value)} />}
        </Field>
      </fieldset>

      <fieldset>
        <legend>Precio y ciudad</legend>
        <div className="row2">
          <Field name="price" label="Precio (MXN)" required error={errors.price}>
            {(p) => <input {...p} className="fi" inputMode="decimal" autoComplete="off" value={values.price} onChange={(e) => set("price", e.target.value)} />}
          </Field>
          <Field name="originalPrice" label="Precio de nuevo (MXN)" error={errors.originalPrice} hint="Opcional. Sirve para mostrar cuánto ahorra quien compra.">
            {(p) => <input {...p} className="fi" inputMode="decimal" autoComplete="off" value={values.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} />}
          </Field>
        </div>
        <Field name="city" label="Ciudad" required error={errors.city}>
          {(p) => <input {...p} className="fi" value={values.city} autoComplete="address-level2" onChange={(e) => set("city", e.target.value)} />}
        </Field>
      </fieldset>

      {clothing ? (
        <fieldset>
          <legend>Datos de la prenda</legend>
          <div className="row2">
            <Field name="size" label="Talla" required error={errors.size}>
              {(p) => (
                <select {...p} className="fi" value={values.size} onChange={(e) => set("size", e.target.value)}>
                  <option value="">Elige la talla</option>
                  {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
            </Field>
            <Field name="fit" label="Corte" required error={errors.fit}>
              {(p) => (
                <select {...p} className="fi" value={values.fit} onChange={(e) => set("fit", e.target.value)}>
                  <option value="">Elige el corte</option>
                  {FITS.map((f) => <option key={f} value={f}>{FIT_LABEL[f]}</option>)}
                </select>
              )}
            </Field>
          </div>
          <div className="row2">
            <Field name="sleeve" label="Manga" required error={errors.sleeve}>
              {(p) => (
                <select {...p} className="fi" value={values.sleeve} onChange={(e) => set("sleeve", e.target.value)}>
                  <option value="">Elige la manga</option>
                  {SLEEVES.map((s) => <option key={s} value={s}>{SLEEVE_LABEL[s]}</option>)}
                </select>
              )}
            </Field>
            <Field name="occasion" label="Ocasión" required error={errors.occasion}>
              {(p) => (
                <select {...p} className="fi" value={values.occasion} onChange={(e) => set("occasion", e.target.value)}>
                  <option value="">Elige la ocasión</option>
                  {OCCASIONS.map((o) => <option key={o} value={o}>{OCCASION_LABEL[o]}</option>)}
                </select>
              )}
            </Field>
          </div>
          <div className="row2">
            <Field name="color" label="Color" required error={errors.color} hint="Por ejemplo: Azul marino, Guinda, Khaki.">
              {(p) => <input {...p} className="fi" value={values.color} onChange={(e) => set("color", e.target.value)} />}
            </Field>
            <Field name="colorFamily" label="Familia de color" required error={errors.colorFamily}>
              {(p) => (
                <select {...p} className="fi" value={values.colorFamily} onChange={(e) => set("colorFamily", e.target.value)}>
                  <option value="">Elige la familia</option>
                  {COLOR_FAMILIES.map((f) => <option key={f} value={f}>{COLOR_FAMILY_LABEL[f]}</option>)}
                </select>
              )}
            </Field>
          </div>
          <Field name="material" label="Material" required error={errors.material}>
            {(p) => <input {...p} className="fi" value={values.material} onChange={(e) => set("material", e.target.value)} />}
          </Field>
          <fieldset>
            <legend>Tecnología (opcional)</legend>
            {TECH_FEATURES.map((t) => (
              <label key={t} className="chk">
                <input
                  type="checkbox"
                  checked={values.techFeatures.includes(t)}
                  onChange={() =>
                    set(
                      "techFeatures",
                      values.techFeatures.includes(t)
                        ? values.techFeatures.filter((x): x is TechFeature => x !== t)
                        : [...values.techFeatures, t],
                    )
                  }
                />
                {TECH_LABEL[t]}
              </label>
            ))}
          </fieldset>
        </fieldset>
      ) : null}

      <div>
        <button type="submit" className="btn" disabled={busy}>
          {busy ? "Guardando…" : "Guardar cambios"}
        </button>
        <Link className="btn btn--q" to="/mis-anuncios">Cancelar</Link>
      </div>
      {Object.values(errors).some(Boolean) && !banner ? <ErrorText>Revisa los campos marcados.</ErrorText> : null}
    </form>
  );
}

export function Component() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const user = useUser();
  const query = useQuery({
    queryKey: ["me", "edit", id],
    queryFn: ({ signal }) => fetchItem(id!, signal),
    enabled: Boolean(id),
    // Always read the current version before editing: If-Match depends on it.
    staleTime: 0,
    gcTime: 0,
  });
  // Offline there is no way to read the current version; the copy of the detail page saved on this device is the
  // best there is. If it is stale the server answers 409 later and the change lands in "Pendientes con problema".
  const saved = id ? queryClient.getQueryData<ItemDetail>(queryKeys.item(id, user?.id ?? null)) : undefined;
  const offlineCopy = !query.data && query.fetchStatus === "paused" ? saved : undefined;

  const data = query.data ?? offlineCopy;
  if (!data && query.fetchStatus === "paused") {
    return (
      <div className="pg pg--narrow" role="status">
        <h1 tabIndex={-1}>Sin conexión</h1>
        <p className="hint" style={{ margin: "0.75rem 0 1.25rem" }}>Para editar este anuncio necesitas haberlo abierto antes con conexión.</p>
        <Link className="btn" to="/mis-anuncios">Volver a lo mío</Link>
      </div>
    );
  }
  if (!data && query.isPending) {
    return (
      <div className="pg pg--narrow" aria-busy="true">
        <h1 className="visually-hidden" tabIndex={-1}>Editar anuncio</h1>
      </div>
    );
  }
  if (!data) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="pg pg--narrow" role="alert">
        <h1 tabIndex={-1}>{notFound ? "No encontramos este anuncio" : "No pudimos cargar el anuncio"}</h1>
        {!notFound ? <button type="button" className="btn" style={{ marginTop: "1.25rem" }} onClick={() => void query.refetch()}>Reintentar</button> : null}
        <Link className="btn btn--q" to="/mis-anuncios">Volver a lo mío</Link>
      </div>
    );
  }

  const item = data;
  return (
    <div className="pg">
      <title>Editar anuncio · 2V</title>
      <h1 tabIndex={-1} style={{ maxWidth: "34rem", margin: "0 auto" }}>Editar anuncio</h1>
      <ItemForm
        // A new version remounts the form with fresh values.
        key={item.version}
        item={item}
        initial={toFormValues(item)}
        onReload={() => {
          void queryClient.invalidateQueries({ queryKey: ["me", "edit", id] });
        }}
      />
    </div>
  );
}
