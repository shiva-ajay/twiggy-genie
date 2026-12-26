import type { Cart } from "../types";

type Props = {
  cart: Cart | null;
  busy: boolean;
  onSetQuantity: (dishId: string, quantity: number) => void;
};

export function CartPanel({ cart, busy, onSetQuantity }: Props) {
  if (cart === null) return null;
  if (cart.items.length === 0) {
    return (
      <section className="slip">
        <h2>Your cart</h2>
        <p>Nothing here yet. Tell Genie what you feel like eating.</p>
      </section>
    );
  }

  return (
    <section className="slip">
      <h2>Your cart</h2>
      <p className="restaurant">{cart.restaurant_name}</p>
      <ul>
        {cart.items.map((item) => (
          <li key={item.dish_id}>
            <span className="dish">{item.name}</span>
            <span className="quantity">
              <button
                aria-label={`One less ${item.name}`}
                disabled={busy}
                onClick={() => onSetQuantity(item.dish_id, item.quantity - 1)}
              >
                −
              </button>
              {item.quantity}
              <button
                aria-label={`One more ${item.name}`}
                disabled={busy || item.quantity >= 50}
                onClick={() => onSetQuantity(item.dish_id, item.quantity + 1)}
              >
                +
              </button>
            </span>
            <span className="price">₹{item.line_total}</span>
          </li>
        ))}
      </ul>
      <p className="total">
        <span>Total</span>
        <span>₹{cart.total}</span>
      </p>
      <p>Arrives in about {cart.eta_minutes} minutes</p>
      {cart.extra_allergens.length > 0 && (
        <p>Also avoiding: {cart.extra_allergens.join(", ").replace("_", " ")}</p>
      )}
      {cart.problems.map((text) => (
        <p key={text} className="error">
          {text}
        </p>
      ))}
      {cart.warnings.map((text) => (
        <p key={text} className="warning">
          {text}
        </p>
      ))}
    </section>
  );
}
