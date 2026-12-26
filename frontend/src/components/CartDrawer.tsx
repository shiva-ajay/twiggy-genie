import { type ReactNode, useEffect, useRef } from "react";

type Props = { children: ReactNode; onClose: () => void };

// Slides in from the right. Escape, the button and a click outside close it.
export function CartDrawer({ children, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      className="drawer"
      aria-label="Cart and orders"
      onClose={onClose}
      // The content fills the dialog, so a click on the dialog itself is outside.
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div>
        <button className="close" onClick={onClose}>
          Close
        </button>
        {children}
      </div>
    </dialog>
  );
}
