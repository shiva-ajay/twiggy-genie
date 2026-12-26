import { useEffect, useRef } from "react";

import type { Cart, Dish } from "../types";

type Props = { cart: Cart; dish: Dish; onKeep: () => void; onSwitch: () => void };

// A cart holds dishes from one restaurant. This asks before the old ones are removed.
export function SwitchCartDialog({ cart, dish, onKeep, onSwitch }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    // onClose also runs when the user presses Escape.
    <dialog ref={dialog} aria-labelledby="switch-title" onClose={onKeep}>
      <h1 id="switch-title">Start a new cart?</h1>
      <p>
        This removes {count === 1 ? "1 dish" : `${count} dishes`} from {cart.restaurant_name} and
        adds {dish.name} from {dish.restaurant_name}.
      </p>
      <div className="buttons">
        <button onClick={onKeep}>Keep my cart</button>
        <button className="primary" onClick={onSwitch}>
          Start new cart
        </button>
      </div>
    </dialog>
  );
}
