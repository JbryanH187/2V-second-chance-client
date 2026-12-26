import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
  /** The content already ends with its own way out. */
  noClose?: boolean;
}

/** Native modal <dialog> as a bottom sheet (centered from 800 px): focus containment, Esc and focus return come free. */
export function Sheet({ open, onClose, title, children, className = "", noClose = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`.trim()}
      aria-labelledby="sheet-title"
      onClose={onClose}
      // A tap on the dimmed backdrop lands on the dialog itself, not on its content.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open ? (
        <>
          <div className="sheet__bar">
            <h2 id="sheet-title">{title}</h2>
            {noClose ? null : (
              <button type="button" className="sheet__x" aria-label="Cerrar" onClick={onClose}><Icon name="close" /></button>
            )}
          </div>
          {children}
        </>
      ) : null}
    </dialog>
  );
}
