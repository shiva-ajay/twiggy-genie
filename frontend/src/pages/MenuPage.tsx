import { type CartTools, DishCard } from "../components/food/DishCard";
import { Rating } from "../components/food/RestaurantCard";
import { Loading, MenuSkeleton } from "../components/shared/Skeleton";
import { getColor } from "../data/cuisines";
import { getPicture } from "../data/pictures";
import { useLoad } from "../hooks/useLoad";
import { useStore } from "../store/store";
import type { MenuDish } from "../types/types";

type Props = {
  restaurantId: string;
  search: string; // the list to go back to, such as "dish=Dosa"
  tools: CartTools;
};

export function MenuPage({ restaurantId, search, tools }: Props) {
  const profile = useStore((store) => store.profile);
  const foodVersion = useStore((store) => store.foodVersion);
  const menu = useStore((store) => store.menus[restaurantId]?.menu); // undefined = loading
  const loadMenu = useStore((store) => store.loadMenu);
  const { error, retry } = useLoad(() => loadMenu(restaurantId), [foodVersion]);

  const back = <a href={`#${search}`}>{search ? "Back to restaurants" : "Back to the start"}</a>;
  if (error || !menu) {
    return (
      <section className="page">
        {back}
        {error ? (
          <div className="error box" role="alert">
            {error}
            <button onClick={retry}>Try again</button>
          </div>
        ) : (
          <>
            <Loading text="Loading the menu" />
            <MenuSkeleton />
          </>
        )}
      </section>
    );
  }

  const { restaurant, dishes } = menu;
  // This happens when the user changes the city while a menu is open.
  if (profile && restaurant.city !== profile.city) {
    return (
      <section className="page">
        {back}
        <h2>{restaurant.name}</h2>
        <p>
          This restaurant is in {restaurant.city} and doesn’t deliver to {profile.city}.
        </p>
      </section>
    );
  }

  // The dish you were looking for comes first.
  const wanted = new URLSearchParams(search).get("dish");
  const isWanted = (dish: MenuDish) =>
    wanted !== null && dish.name.toLowerCase().includes(wanted.toLowerCase());
  const allowed = dishes.filter((dish) => dish.can_add);
  const first = allowed.filter(isWanted);
  const others = allowed.filter((dish) => !isWanted(dish));
  const blocked = dishes.filter((dish) => !dish.can_add);

  const pictures = [...new Set([...first, ...others].map((dish) => getPicture(dish.name)))];
  pictures.splice(3); // three are enough for the top of the page

  const showDishes = (list: MenuDish[]) => (
    <div className="dishes">
      {list.map((dish) => (
        <DishCard
          key={dish.id}
          dish={{ ...dish, restaurant_name: restaurant.name }}
          tools={tools}
        />
      ))}
    </div>
  );

  return (
    <section className="page">
      {back}
      <header className="shop-front" style={{ background: getColor(restaurant.cuisine) }}>
        <div>
          <h2>{restaurant.name}</h2>
          <p>
            <Rating value={restaurant.rating} /> {restaurant.cuisine}, {restaurant.distance_km} km
            away in {restaurant.city}
          </p>
          <p>Open {restaurant.open_hours}</p>
        </div>
        {pictures.map((picture) => (
          <img key={picture} src={picture} alt="" width={96} height={96} />
        ))}
      </header>
      {!restaurant.within_open_hours && (
        <p className="warning">It may be closed right now. Its hours are {restaurant.open_hours}.</p>
      )}
      {first.length > 0 && (
        <>
          <h3>{wanted}</h3>
          {showDishes(first)}
        </>
      )}
      {others.length > 0 && (
        <>
          <h3>{first.length > 0 ? "More from this restaurant" : "Menu"}</h3>
          {showDishes(others)}
        </>
      )}
      {blocked.length > 0 && (
        <details open={allowed.length === 0}>
          <summary>Not for you ({blocked.length})</summary>
          <ul className="blocked">
            {blocked.map((dish) => (
              <li key={dish.id}>
                {dish.name}, ₹{dish.price}
                <span className="facts">{dish.blocked_reasons.join(". ")}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
