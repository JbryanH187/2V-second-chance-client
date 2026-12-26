import { useEffect, useRef, useState } from "react";
import { Field } from "../components/Field";
import { Icon } from "../components/Icon";
import { useBackHandler } from "../app/shell";
import { useListingSubmit } from "../hooks/use-listing-submit";
import { PHOTO_ACCEPT, photoErrorMessage, usePhoto } from "../hooks/use-photo";
import { prefersReducedMotion } from "../hooks/use-reduced-motion";
import { ApiError } from "../api/client";
import {
  CATEGORIES, CATEGORY_LABEL, COLOR_FAMILIES, COLOR_FAMILY_LABEL, CONDITIONS, CONDITION_LABEL, FITS, FIT_LABEL,
  OCCASIONS, OCCASION_LABEL, SIZES, SLEEVES, SLEEVE_LABEL, TECH_FEATURES, TECH_LABEL, type TechFeature,
} from "../lib/domain";
import { EMPTY_FORM, validateItemForm, type FormErrors, type ItemFormValues } from "../lib/item-form";
import "../styles/sell.css";

export const NO_PHOTO_NOTE = "Se enviará sin la foto: sin conexión no se puede subir. Agrégala después, editando el anuncio.";

type Key = keyof ItemFormValues;

/** The questions, one per screen. Each lists the fields it answers; the last one exists only for clothing. */
interface Step {
  title: string;
  fields: Key[];
}
const STEPS: Step[] = [
  { title: "Empieza con una foto", fields: [] },
  { title: "¿Qué es?", fields: ["title", "category", "brand"] },
  { title: "¿Cómo está?", fields: ["condition", "description"] },
  { title: "¿Cuánto pides?", fields: ["price", "originalPrice", "city"] },
  { title: "Los datos de la prenda", fields: ["size", "fit", "sleeve", "occasion", "color", "colorFamily", "material"] },
];

const CONDITION_HINT: Record<string, string> = { like_new: "Casi no se usó", very_good: "Marcas leves", good: "Se nota el uso" };

export function Component() {
  const photo = usePhoto();
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<ItemFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [message, setMessage] = useState("");
  const [waking, setWaking] = useState(false);
  const body = useRef<HTMLFormElement>(null);
  const clothing = values.category === "clothing";
  const last = STEPS.length - (clothing ? 1 : 2);

  const listing = useListingSubmit({
    mode: "create",
    onFieldErrors: (errs) => {
      setErrors(errs);
      const at = STEPS.findIndex((s) => s.fields.some((f) => errs[f]));
      if (at >= 0) setStep(at);
    },
    queuedNote: () => (photo.file ? NO_PHOTO_NOTE : undefined),
  });

  useBackHandler(step > 0 ? () => setStep((s) => s - 1) : null);

  // Each question takes the focus when it appears: the first field, or the question itself.
  const arrived = useRef(false);
  useEffect(() => {
    if (!arrived.current) {
      arrived.current = true;
      return;
    }
    const target = body.current?.querySelector<HTMLElement>("input:not([type=file]), select, textarea");
    (target ?? document.querySelector<HTMLElement>("main h1"))?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [step]);

  const set = <K extends Key>(key: K, value: ItemFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
    setMessage("");
  };

  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    photo.choose(file);
    setMessage("");
    if (!prefersReducedMotion()) setWaking(true);
  };

  /** The model is what the person called it: the API wants one and the questions never ask twice. */
  const complete = (): ItemFormValues => ({ ...values, model: values.title });

  const stepErrors = (at: number): FormErrors => {
    const all = validateItemForm(complete(), "create");
    if (all.ok) return {};
    const out: FormErrors = {};
    for (const f of STEPS[at]!.fields) if (all.errors[f]) out[f] = all.errors[f];
    return out;
  };

  const focusInvalid = (errs: FormErrors) => {
    const first = STEPS[step]!.fields.find((f) => errs[f]);
    if (first) requestAnimationFrame(() => body.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus());
  };

  const finish = async () => {
    const all = validateItemForm(complete(), "create");
    if (!all.ok) {
      setErrors(all.errors);
      const at = STEPS.findIndex((s) => s.fields.some((f) => all.errors[f]));
      if (at >= 0 && at !== step) setStep(at);
      return;
    }
    const payload: Record<string, unknown> = { ...all.payload, status: "published" };
    if (photo.file && !listing.offline()) {
      try {
        const imagePath = await photo.upload();
        if (imagePath) payload.imagePath = imagePath;
      } catch (err) {
        if (err instanceof ApiError && err.isNetwork) {
          // The connection went away between the check and the upload: queue it without the photo.
        } else {
          setMessage(photoErrorMessage(err));
          setStep(0);
          return;
        }
      }
    }
    await listing.submit(payload);
  };

  const onSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (listing.pending) return;
    if (step === 0) return void setStep(1);
    const errs = stepErrors(step);
    setErrors(errs);
    const first = Object.values(errs).find(Boolean);
    if (first) {
      setMessage(first);
      focusInvalid(errs);
      return;
    }
    setMessage("");
    if (step < last) setStep(step + 1);
    else void listing.once(finish);
  };

  const current = STEPS[step]!;
  const noPhoto = step === 0 && !photo.file;
  const field = (name: Key, label: string, props: { hint?: string; required?: boolean } = {}) => ({ name, label, error: errors[name], ...props });

  return (
    <div className="pg">
      <title>Vender · 2V</title>
      <div className="step">
        <p className="k">
          <span className="vh">Paso {step + 1} de {last + 1}</span>
          {Array.from({ length: last + 1 }, (_, i) => (
            <i key={i} className={i <= step ? "on" : ""} aria-hidden="true" />
          ))}
        </p>
        <h1 tabIndex={-1}>{current.title}</h1>
        <form className="body" ref={body} onSubmit={onSubmit} noValidate>
          <div>
            {step === 0 ? (
              <div className="pic">
                {photo.preview ? (
                  <>
                    <img src={photo.preview} alt="Tu foto" />
                    {waking ? (
                      <span className="wake" aria-hidden="true">
                        <i />
                        <b onAnimationEnd={() => setWaking(false)} />
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span>
                    <Icon name="camera" />
                    <strong>Toma una foto</strong>
                    o elige una de tu galería
                  </span>
                )}
                <input type="file" accept={PHOTO_ACCEPT} aria-label="Elegir foto" onChange={(e) => choosePhoto(e.target.files?.[0])} />
              </div>
            ) : null}

            {step === 1 ? (
              <>
                <Field {...field("title", "Nombre", { required: true })}>
                  {(p) => (
                    <input {...p} className="fi" maxLength={120} autoComplete="off" placeholder="Fujifilm X100V…" value={values.title} onChange={(e) => set("title", e.target.value)} />
                  )}
                </Field>
                <Field {...field("category", "Categoría", { required: true })}>
                  {(p) => (
                    <select {...p} className="fi" value={values.category} onChange={(e) => set("category", e.target.value)}>
                      <option value="">Elige una categoría</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field {...field("brand", "Marca", { required: true })}>
                  {(p) => <input {...p} className="fi" maxLength={80} autoComplete="off" value={values.brand} onChange={(e) => set("brand", e.target.value)} />}
                </Field>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <div role="radiogroup" aria-label="Estado" data-field="condition">
                  {CONDITIONS.map((c) => (
                    <label key={c} className="opt">
                      <input type="radio" name="e" value={c} checked={values.condition === c} onChange={() => set("condition", c)} />
                      <span>
                        {CONDITION_LABEL[c]}
                        <small>{CONDITION_HINT[c]}</small>
                      </span>
                    </label>
                  ))}
                </div>
                <Field {...field("description", "Su historia", { hint: "Cuéntalo como lo viviste: «Dos temporadas de pesca», no «estado: usado»." })}>
                  {(p) => (
                    <textarea {...p} className="fi" rows={4} maxLength={4000} value={values.description} onChange={(e) => set("description", e.target.value)} />
                  )}
                </Field>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <Field {...field("price", "Precio en pesos", { required: true })}>
                  {(p) => (
                    <input {...p} className="fi" inputMode="decimal" autoComplete="off" placeholder="8500…" value={values.price} onChange={(e) => set("price", e.target.value)} />
                  )}
                </Field>
                <Field {...field("originalPrice", "Cuánto costaba nuevo (opcional)", { hint: "Sirve para mostrar cuánto ahorra quien compra." })}>
                  {(p) => (
                    <input {...p} className="fi" inputMode="decimal" autoComplete="off" value={values.originalPrice} onChange={(e) => set("originalPrice", e.target.value)} />
                  )}
                </Field>
                <Field {...field("city", "Ciudad", { required: true })}>
                  {(p) => <input {...p} className="fi" autoComplete="address-level2" maxLength={80} value={values.city} onChange={(e) => set("city", e.target.value)} />}
                </Field>
              </>
            ) : null}

            {step === 4 ? (
              <>
                <Field {...field("size", "Talla", { required: true })}>
                  {(p) => (
                    <select {...p} className="fi" value={values.size} onChange={(e) => set("size", e.target.value)}>
                      <option value="">Elige la talla</option>
                      {SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  )}
                </Field>
                <Field {...field("fit", "Corte", { required: true })}>
                  {(p) => (
                    <select {...p} className="fi" value={values.fit} onChange={(e) => set("fit", e.target.value)}>
                      <option value="">Elige el corte</option>
                      {FITS.map((f) => <option key={f} value={f}>{FIT_LABEL[f]}</option>)}
                    </select>
                  )}
                </Field>
                <Field {...field("sleeve", "Manga", { required: true })}>
                  {(p) => (
                    <select {...p} className="fi" value={values.sleeve} onChange={(e) => set("sleeve", e.target.value)}>
                      <option value="">Elige la manga</option>
                      {SLEEVES.map((s) => <option key={s} value={s}>{SLEEVE_LABEL[s]}</option>)}
                    </select>
                  )}
                </Field>
                <Field {...field("occasion", "Ocasión", { required: true })}>
                  {(p) => (
                    <select {...p} className="fi" value={values.occasion} onChange={(e) => set("occasion", e.target.value)}>
                      <option value="">Elige la ocasión</option>
                      {OCCASIONS.map((o) => <option key={o} value={o}>{OCCASION_LABEL[o]}</option>)}
                    </select>
                  )}
                </Field>
                <Field {...field("color", "Color", { required: true, hint: "Por ejemplo: Azul marino, Guinda, Khaki." })}>
                  {(p) => <input {...p} className="fi" autoComplete="off" value={values.color} onChange={(e) => set("color", e.target.value)} />}
                </Field>
                <Field {...field("colorFamily", "Familia de color", { required: true })}>
                  {(p) => (
                    <select {...p} className="fi" value={values.colorFamily} onChange={(e) => set("colorFamily", e.target.value)}>
                      <option value="">Elige la familia</option>
                      {COLOR_FAMILIES.map((f) => <option key={f} value={f}>{COLOR_FAMILY_LABEL[f]}</option>)}
                    </select>
                  )}
                </Field>
                <Field {...field("material", "Material", { required: true })}>
                  {(p) => <input {...p} className="fi" autoComplete="off" value={values.material} onChange={(e) => set("material", e.target.value)} />}
                </Field>
                <fieldset>
                  <legend>Tecnología (opcional)</legend>
                  {TECH_FEATURES.map((t) => (
                    <label key={t} className="chk">
                      <input
                        type="checkbox"
                        checked={values.techFeatures.includes(t)}
                        onChange={() =>
                          set("techFeatures", values.techFeatures.includes(t)
                            ? values.techFeatures.filter((x): x is TechFeature => x !== t)
                            : [...values.techFeatures, t])
                        }
                      />
                      {TECH_LABEL[t]}
                    </label>
                  ))}
                </fieldset>
              </>
            ) : null}
          </div>

          <p className="oops" role="alert">{message || listing.banner?.text || ""}</p>
          <div className="go">
            <button className={noPhoto ? "btn btn--q" : "btn"} disabled={listing.pending}>
              {listing.pending
                ? "Publicando…"
                : step === last
                  ? "Publicar"
                  : noPhoto
                    ? "Ahora no, seguir sin foto"
                    : "Seguir"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
