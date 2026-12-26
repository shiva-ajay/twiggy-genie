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
      aria-labelledby="drawer-title"
      onClose={onClose}
      // The content fills the dialog, so a click on the dialog itself is outside.
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div>
        <header>
          <h1 id="drawer-title">Cart and orders</h1>
          <button onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
