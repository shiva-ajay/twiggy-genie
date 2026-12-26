import { getColor } from "../../data/cuisines";
import { getPicture } from "../../data/pictures";
import type { RestaurantResult } from "../../types/types";

// search is the list this card is in, such as "dish=Dosa", so the menu can link back to it.
type Props = { result: RestaurantResult; search?: string; onOpen?: () => void };

export function RestaurantCard({ result, search = "", onOpen }: Props) {
  const { restaurant, top_dishes } = result;
  // Two dishes can have the same picture. Show it once.
  const pictures = [...new Set(top_dishes.map((dish) => getPicture(dish.name)))];
  return (
    <a
      className="shop"
      href={`#${search && `${search}&`}restaurant=${restaurant.id}`}
      onClick={onOpen}
    >
      <div className="window" style={{ background: getColor(restaurant.cuisine) }}>
        {pictures.map((picture) => (
          <img key={picture} src={picture} alt="" width={96} height={96} loading="lazy" />
        ))}
        <span className="time">{result.fastest_eta_minutes} min</span>
      </div>
      <h3>
        {restaurant.name} <Rating value={restaurant.rating} />
      </h3>
      <p className="facts">
        {restaurant.cuisine}, {restaurant.distance_km} km away
      </p>
      <ul className="prices">
        {top_dishes.map((dish) => (
          <li key={dish.id}>
            {dish.name} <span className="price">₹{dish.price}</span>
          </li>
        ))}
      </ul>
      <p className="from">
        {result.matching_dishes === 1 ? "1 dish" : `${result.matching_dishes} dishes`} from ₹
        {result.lowest_price}
      </p>
    </a>
  );
}

export function Rating({ value }: { value: number }) {
  return (
    <span className={value >= 4 ? "rating" : "rating lower"}>
      <span className="visually-hidden">Rated </span>
      {value.toFixed(1)}
      <span aria-hidden="true"> ★</span>
    </span>
  );
}
