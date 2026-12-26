import { useEffect, useState } from "react";

import { getMenu } from "../api";
import { type CartTools, DishCard } from "../components/DishCard";
import { Rating } from "../components/RestaurantCard";
import { Loading, MenuSkeleton } from "../components/Skeleton";
import { getColor } from "../cuisines";
import { getPicture } from "../pictures";
import type { Menu, MenuDish, Profile } from "../types";

type Props = {
  restaurantId: string;
  search: string; // the list to go back to, such as "dish=Dosa"
  profile: Profile;
  tools: CartTools;
};

export function MenuPage({ restaurantId, search, profile, tools }: Props) {
  const [menu, setMenu] = useState<Menu | null>(null); // null = loading
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);

  // Load it again after a profile change, because other dishes may be safe now.
  useEffect(() => {
    let isOld = false;
    setError("");
    setMenu(null); // the old menu may not be safe any more
    getMenu(restaurantId).then(
      (found) => !isOld && setMenu(found),
      (problem: Error) => !isOld && setError(problem.message),
    );
    return () => {
      isOld = true;
    };
  }, [restaurantId, profile, tries]);

  const back = <a href={`#${search}`}>{search ? "Back to restaurants" : "Back to the start"}</a>;
  if (error || menu === null) {
    return (
      <section className="page">
        {back}
        {error ? (
          <div className="error box" role="alert">
            {error}
            <button onClick={() => setTries(tries + 1)}>Try again</button>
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
