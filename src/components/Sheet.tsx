import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

/** Native modal <dialog> as a bottom sheet (centered from 800 px): focus containment, Esc and focus return come free. */
export function Sheet({ open, onClose, title, children, className = "" }: Props) {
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
          <h2 id="sheet-title">{title}</h2>
          {children}
        </>
      ) : null}
    </dialog>
  );
}
