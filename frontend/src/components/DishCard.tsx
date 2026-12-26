import { getPicture } from "../pictures";
import type { Cart, Dish } from "../types";
import { Quantity } from "./Quantity";

// What every dish card needs to know about the cart.
export type CartTools = {
  cart: Cart | null;
  busy: boolean;
  onAdd: (dish: Dish, excludeAllergens: string[]) => void;
  onSetQuantity: (dishId: string, quantity: number) => void;
};

const VEG_TYPES: Record<string, string> = { veg: "Veg", nonveg: "Non-veg", egg: "Has egg" };

type Props = {
  dish: Dish;
  tools: CartTools;
  excludeAllergens?: string[];
  showRestaurant?: boolean;
};

export function DishCard({ dish, tools, excludeAllergens = [], showRestaurant = false }: Props) {
  const inCart = tools.cart?.items.find((item) => item.dish_id === dish.id);
  return (
    <article className="dish" data-dish={dish.id}>
      <img src={getPicture(dish.name)} alt="" width={96} height={96} loading="lazy" />
      <h4>{dish.name}</h4>
      <div>
        <p className="price">₹{dish.price}</p>
        {showRestaurant && <p>{dish.restaurant_name}</p>}
        <p className="facts">
          <span className={`mark ${dish.veg_type}`} />
          {VEG_TYPES[dish.veg_type]}, {describeSpice(dish.spice_level)}
        </p>
        <p className="facts">Arrives in about {dish.eta_minutes} min</p>
      </div>
      <footer>
        {inCart ? (
          <Quantity item={inCart} busy={tools.busy} onChange={tools.onSetQuantity} />
        ) : (
          <button
            className="add"
            aria-label={`Add ${dish.name}`}
            disabled={tools.busy}
            onClick={() => tools.onAdd(dish, excludeAllergens)}
          >
            Add
          </button>
        )}
      </footer>
    </article>
  );
}

function describeSpice(level: number): string {
  if (level === 0) return "not spicy";
  if (level < 3) return "mild";
  return level === 3 ? "spicy" : "very spicy";
}
