import type { CartItem } from "../../types/types";

const MAX_QUANTITY = 50; // the same limit as in the backend

type Props = {
  item: CartItem;
  busy: boolean;
  onChange: (dishId: string, quantity: number) => void;
};

// The − 1 + buttons, on the dish cards and in the cart.
export function Quantity({ item, busy, onChange }: Props) {
  return (
    <div className="quantity">
      <button
        aria-label={`One less ${item.name}`}
        disabled={busy}
        onClick={() => onChange(item.dish_id, item.quantity - 1)}
      >
        −
      </button>
      <span>{item.quantity}</span>
      <button
        aria-label={`One more ${item.name}`}
        disabled={busy || item.quantity >= MAX_QUANTITY}
        onClick={() => onChange(item.dish_id, item.quantity + 1)}
      >
        +
      </button>
    </div>
  );
}
