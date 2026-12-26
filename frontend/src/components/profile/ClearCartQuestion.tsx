import { useEffect, useRef } from "react";

import { useStore } from "../../store/store";

type Props = { city: string; onAnswer: (yes: boolean) => void };

// A restaurant doesn't deliver to another city, so moving there empties the cart. Ask first.
export function ClearCartQuestion({ city, onAnswer }: Props) {
  const restaurant = useStore((store) => store.cart?.restaurant_name);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} aria-labelledby="clear-cart" onClose={() => onAnswer(false)}>
      <h1 id="clear-cart">Change city to {city}?</h1>
      <p>
        {restaurant} doesn’t deliver to {city}, so your cart will be emptied.
      </p>
      <div className="buttons">
        <button type="button" autoFocus onClick={() => onAnswer(false)}>
          Keep my cart
        </button>
        <button type="button" className="primary" onClick={() => onAnswer(true)}>
          Change city
        </button>
      </div>
    </dialog>
  );
}
