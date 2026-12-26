import { useId, type ReactNode } from "react";
import { ErrorText } from "./ErrorText";

interface RenderProps {
  id: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
  "data-field": string;
}

interface Props {
  name: string;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  required?: boolean;
  children: (props: RenderProps) => ReactNode;
}

/** Label + control + hint + error, wired with aria-invalid and aria-describedby. */
export function Field({ name, label, error, hint, required, children }: Props) {
  const uid = useId();
  const id = `${uid}-${name}`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy, "data-field": name })}
      {hint ? <p className="field__hint" id={hintId}>{hint}</p> : null}
      {error ? <ErrorText id={errorId}>{error}</ErrorText> : null}
    </div>
  );
}
