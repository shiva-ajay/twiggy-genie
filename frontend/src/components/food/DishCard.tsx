import { getPicture } from "../../data/pictures";
import { useStore } from "../../store/store";
import type { Dish } from "../../types/types";
import { Quantity } from "../cart/Quantity";
import { ALLERGENS } from "../profile/ProfileFields";
import { Rating } from "./RestaurantCard";

// What the cards need from HomePage.
export type CartTools = {
  busy: boolean;
  savingDish: string | null; // the dish that is being added or changed right now
  onAdd: (dish: Dish, excludeAllergens: string[]) => void;
  onSetQuantity: (dishId: string, quantity: number) => void;
  onOpenMenu: () => void; // the card's link chooses the menu, this shows the Food tab
};

const VEG_TYPES: Record<string, string> = { veg: "Veg", nonveg: "Non-veg", egg: "Has egg" };

type Props = {
  dish: Dish;
  tools: CartTools;
  excludeAllergens?: string[];
  showRestaurant?: boolean;
};

export function DishCard({ dish, tools, excludeAllergens = [], showRestaurant = false }: Props) {
  const inCart = useStore((store) => store.cart?.items.find((item) => item.dish_id === dish.id));
  return (
    <article className="dish" data-dish={dish.id}>
      <img src={getPicture(dish.name)} alt="" width={96} height={96} loading="lazy" />
      <h4>{dish.name}</h4>
      <div>
        <p>
          <span className="price">₹{dish.price}</span>{" "}
          {dish.rating !== undefined && <Rating value={dish.rating} />}
        </p>
        {showRestaurant && <p>{dish.restaurant_name}</p>}
        <p className="facts">
          <span className={`mark ${dish.veg_type}`} />
          {VEG_TYPES[dish.veg_type]}, {describeSpice(dish.spice_level)}
          {dish.jain_friendly && ", Jain friendly"}
        </p>
        {dish.allergens && <p className="facts">{describeAllergens(dish.allergens)}</p>}
        <p className="facts">Arrives in about {dish.eta_minutes} min</p>
      </div>
      <footer aria-busy={tools.savingDish === dish.id}>
        {inCart ? (
          <Quantity item={inCart} busy={tools.busy} onChange={tools.onSetQuantity} />
        ) : (
          <button
            className="add"
            aria-label={`Add to cart: ${dish.name}`}
            disabled={tools.busy}
            onClick={() => tools.onAdd(dish, excludeAllergens)}
          >
            Add to cart
          </button>
        )}
      </footer>
    </article>
  );
}

// "Listed", because we only know what the restaurant tells us.
function describeAllergens(allergens: string[]): string {
  if (allergens.length === 0) return "No allergens listed";
  return `Contains ${allergens.map((name) => ALLERGENS[name].toLowerCase()).join(", ")}`;
}

function describeSpice(level: number): string {
  if (level === 0) return "not spicy";
  if (level < 3) return "mild";
  return level === 3 ? "spicy" : "very spicy";
}
