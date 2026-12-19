import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A modal `<dialog>`, the one every dialog is built on: Escape and a click on
 * the backdrop close it. Mark the control to focus first with `data-autofocus`.
 * Without `title`, the content brings its own heading and names it in `labelledBy`.
 * While `busy`, neither Escape nor the backdrop closes it.
 */
export function Modal({
  title,
  labelledBy,
  onClose,
  children,
  className,
  busy = false,
}: {
  title?: ReactNode;
  labelledBy?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      d.showModal();
      // showModal focuses the first control; React's autoFocus runs too early.
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
  }, []);

  return (
    <dialog
      ref={ref}
      className={className ? `dialog ${className}` : "dialog"}
      aria-labelledby={title !== undefined ? `${id}-title` : labelledBy}
      aria-busy={busy || undefined}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      {title !== undefined && <h2 id={`${id}-title`}>{title}</h2>}
      {children}
    </dialog>
  );
}
