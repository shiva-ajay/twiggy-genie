import { getPicture } from "../../data/pictures";
import { useStore } from "../../store/store";
import { ALLERGENS } from "../profile/ProfileFields";
import { CartSkeleton } from "../shared/Skeleton";
import { Quantity } from "./Quantity";

type Props = {
  busy: boolean;
  onSetQuantity: (dishId: string, quantity: number) => void;
  onForgetAllergen: (allergen: string) => void;
  onOrder: () => void;
};

export function CartPanel({ busy, onSetQuantity, onForgetAllergen, onOrder }: Props) {
  const cart = useStore((store) => store.cart);
  if (cart === null) return <CartSkeleton />;
  // Allergies from the chat, such as a friend's. They stay for later orders until removed.
  const avoiding = cart.extra_allergens.map((name) => (
    <p key={name}>
      Also avoiding {ALLERGENS[name]}.{" "}
      <button className="link" disabled={busy} onClick={() => onForgetAllergen(name)}>
        Stop avoiding {ALLERGENS[name]}
      </button>
    </p>
  ));
  if (cart.items.length === 0) {
    return (
      <section className="cart box">
        <h2>Your cart is empty</h2>
        <p>Pick a dish, or tell Genie what you feel like eating.</p>
        {avoiding}
      </section>
    );
  }

  return (
    <section className="cart box">
      <h2>Your cart</h2>
      <p>{cart.restaurant_name}</p>
      <ul>
        {cart.items.map((item) => (
          <li key={item.dish_id}>
            <img src={getPicture(item.name)} alt="" width={48} height={48} />
            <span>{item.name}</span>
            <Quantity item={item} busy={busy} onChange={onSetQuantity} />
            <span className="price">₹{item.line_total}</span>
          </li>
        ))}
      </ul>
      <p className="total">
        <span>Total</span>
        <span>₹{cart.total}</span>
      </p>
      <p className="facts">No extra fees. Arrives in about {cart.eta_minutes} min.</p>
      {avoiding}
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
      <button
        className="primary"
        disabled={busy || cart.problems.length > 0}
        onClick={onOrder}
      >
        Review and order
      </button>
      <p className="facts">Genie shows you the order first, and waits for your yes.</p>
    </section>
  );
}
