import { useState } from "react";
import {
  COLOR_FAMILIES, COLOR_FAMILY_LABEL, COLOR_FAMILY_SWATCHES, CONDITIONS, CONDITION_LABEL, DEMO_CITIES, FITS,
  FIT_LABEL, OCCASIONS, OCCASION_LABEL, SIZES, SLEEVES, SLEEVE_LABEL, TECH_FEATURES, TECH_LABEL,
} from "../../lib/domain";
import type { SearchState } from "../../lib/search-params";
import type { Facet } from "../../api/types";

interface Props {
  state: SearchState;
  update: (patch: Partial<SearchState>) => void;
  facets: Partial<Record<"category" | "condition" | "size" | "colorFamily", Facet>> | undefined;
  brands: Array<{ brand: string; count: number }>;
  idPrefix: string;
}

const BRANDS_COLLAPSED = 8;

function toggle<T extends string>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

interface CheckProps {
  checked: boolean;
  onChange: () => void;
  count?: number | undefined;
  children: React.ReactNode;
}
function CheckRow({ checked, onChange, count, children }: CheckProps) {
  return (
    <label className="chk">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{children}</span>
      {count != null ? <span className="chk__n">{count}</span> : null}
    </label>
  );
}

function ToggleChip({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  );
}

function PriceField({
  id, label, value, onCommit,
}: { id: string; label: string; value: number | null; onCommit: (v: number | null) => void }) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const commit = () => {
    const t = text.trim();
    const n = /^\d{1,9}$/.test(t) ? Number(t) : null;
    if (n !== value) onCommit(n);
    if (n === null) setText("");
  };
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <input
        id={id}
        className="fi"
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.code === "Enter" || e.code === "NumpadEnter") {
            e.preventDefault();
            commit();
          }
        }}
      />
    </div>
  );
}

export function FiltersForm({ state, update, facets, brands, idPrefix }: Props) {
  const [allBrands, setAllBrands] = useState(false);
  const clothing = state.category === "clothing";
  const shownBrands = allBrands
    ? brands
    : brands.filter((b, i) => i < BRANDS_COLLAPSED || state.brand.includes(b.brand));
  const knownCity = state.city == null || (DEMO_CITIES as readonly string[]).includes(state.city);
  const cities: readonly string[] = knownCity ? DEMO_CITIES : [state.city as string, ...DEMO_CITIES];

  return (
    <div className="filters">
      <fieldset>
        <legend>Estado</legend>
        {CONDITIONS.map((c) => (
          <CheckRow
            key={c}
            checked={state.condition.includes(c)}
            onChange={() => update({ condition: toggle(state.condition, c) })}
            count={facets?.condition?.[c]}
          >
            {CONDITION_LABEL[c]}
          </CheckRow>
        ))}
      </fieldset>

      <fieldset>
        <legend>Precio (MXN)</legend>
        <div className="price">
          <PriceField
            key={`min-${state.minPrice ?? ""}`}
            id={`${idPrefix}-min`}
            label="Mínimo"
            value={state.minPrice}
            onCommit={(v) => update({ minPrice: v })}
          />
          <PriceField
            key={`max-${state.maxPrice ?? ""}`}
            id={`${idPrefix}-max`}
            label="Máximo"
            value={state.maxPrice}
            onCommit={(v) => update({ maxPrice: v })}
          />
        </div>
      </fieldset>

      {brands.length > 0 ? (
        <fieldset>
          <legend>Marca</legend>
          {shownBrands.map((b) => (
            <CheckRow
              key={b.brand}
              checked={state.brand.includes(b.brand)}
              onChange={() => update({ brand: toggle(state.brand, b.brand) })}
              count={b.count}
            >
              {b.brand}
            </CheckRow>
          ))}
          {brands.length > BRANDS_COLLAPSED ? (
            <button
              type="button"
              className="more-brands"
              aria-expanded={allBrands}
              onClick={() => setAllBrands((v) => !v)}
            >
              {allBrands ? "Ver menos marcas" : `Ver las ${brands.length} marcas`}
            </button>
          ) : null}
        </fieldset>
      ) : null}

      <div >
        <div className="field">
          <label className="field__label" htmlFor={`${idPrefix}-city`}>Ciudad</label>
          <select
            id={`${idPrefix}-city`}
            className="fi"
            value={state.city ?? ""}
            onChange={(e) => update({ city: e.target.value || null })}
          >
            <option value="">Todas las ciudades</option>
            {cities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {clothing ? (
        <>
          <fieldset>
            <legend>Talla</legend>
            <div className="toggles">
              {SIZES.map((s) => (
                <ToggleChip key={s} checked={state.size.includes(s)} onChange={() => update({ size: toggle(state.size, s) })}>
                  <span>{s}</span>
                  {facets?.size?.[s] != null ? <span className="visually-hidden"> ({facets.size[s]})</span> : null}
                </ToggleChip>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend>Corte</legend>
            {FITS.map((f) => (
              <CheckRow key={f} checked={state.fit.includes(f)} onChange={() => update({ fit: toggle(state.fit, f) })}>
                {FIT_LABEL[f]}
              </CheckRow>
            ))}
          </fieldset>

          <fieldset>
            <legend>Manga</legend>
            {SLEEVES.map((s) => (
              <CheckRow key={s} checked={state.sleeve.includes(s)} onChange={() => update({ sleeve: toggle(state.sleeve, s) })}>
                {SLEEVE_LABEL[s]}
              </CheckRow>
            ))}
          </fieldset>

          <fieldset>
            <legend>Ocasión</legend>
            {OCCASIONS.map((o) => (
              <CheckRow key={o} checked={state.occasion.includes(o)} onChange={() => update({ occasion: toggle(state.occasion, o) })}>
                {OCCASION_LABEL[o]}
              </CheckRow>
            ))}
          </fieldset>

          <fieldset>
            <legend>Familia de color</legend>
            {COLOR_FAMILIES.map((f) => (
              <CheckRow
                key={f}
                checked={state.colorFamily.includes(f)}
                onChange={() => update({ colorFamily: toggle(state.colorFamily, f) })}
                count={facets?.colorFamily?.[f]}
              >
                <span className="family">
                  <span className="swatches" aria-hidden="true">
                    {COLOR_FAMILY_SWATCHES[f].map((c) => (
                      <span key={c.hex} className="swatch" style={{ backgroundColor: c.hex }} />
                    ))}
                  </span>
                  <span>{COLOR_FAMILY_LABEL[f]}</span>
                </span>
              </CheckRow>
            ))}
          </fieldset>

          <fieldset>
            <legend>Tecnología</legend>
            {TECH_FEATURES.map((t) => (
              <CheckRow
                key={t}
                checked={state.techFeatures.includes(t)}
                onChange={() => update({ techFeatures: toggle(state.techFeatures, t) })}
              >
                <span>{TECH_LABEL[t]}</span>
              </CheckRow>
            ))}
          </fieldset>
        </>
      ) : null}
    </div>
  );
}
