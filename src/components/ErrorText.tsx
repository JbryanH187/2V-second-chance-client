import { Icon } from "./Icon";

/** Error message with a non-color cue (icon + "Error:" for screen readers), as WCAG 1.4.1 asks. */
export function ErrorText({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p className="field__error" id={id}>
      <Icon name="alert" className="ico" />
      <span>
        <span className="visually-hidden">Error: </span>
        {children}
      </span>
    </p>
  );
}
