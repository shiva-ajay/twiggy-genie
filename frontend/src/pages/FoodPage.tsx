import { useEffect, useRef, useState } from "react";

import { searchRestaurants } from "../api";
import { type CartTools, DishCard } from "../components/DishCard";
import { Hero } from "../components/Hero";
import { HowItWorks } from "../components/HowItWorks";
import { LocationForm } from "../components/LocationForm";
import type { Profile, SearchResult } from "../types";

// The 8 cuisines that the restaurants have.
const CUISINES = [
  { name: "Biryani", picture: "chicken-biryani", color: "#ffe08a", hot: true },
  { name: "South Indian", picture: "dosa", color: "#8fe0a8", hot: false },
  { name: "Chinese", picture: "noodles", color: "#ff9f8a", hot: true },
  { name: "North Indian", picture: "butter-chicken", color: "#9fd8ff", hot: true },
  { name: "Street Food", picture: "pani-puri", color: "#b9e769", hot: false },
  { name: "Seafood", picture: "crab", color: "#8ee6e0", hot: false },
  { name: "Healthy", picture: "paneer-salad", color: "#ffc27a", hot: false },
  { name: "Desserts", picture: "gulab-jamun", color: "#d3b8ff", hot: false },
];
// What each button adds to the search.
const FILTERS: Record<string, Record<string, string>> = {
  "Under 30 min": { max_eta_minutes: "30" },
  "Under ₹300": { max_price: "300" },
  Spicy: { min_spice: "3" },
  "Veg only": { veg_only: "true" },
};

type Props = {
  profile: Profile;
  tools: CartTools;
  happy: boolean;
  still: boolean;
  onAsk: (message: string) => void;
  onProfileSaved: (profile: Profile) => void;
  onError: (message: string) => void;
};

export function FoodPage({ profile, tools, happy, still, onAsk, onProfileSaved, onError }: Props) {
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [filters, setFilters] = useState<string[]>([]);
  const [result, setResult] = useState<SearchResult | null>(null); // null = searching
  const results = useRef<HTMLElement>(null);

  // Search again when the cuisine, a filter or the profile changes.
  useEffect(() => {
    if (cuisine === null || !profile.address) return;
    let isOld = false; // a newer search has started, so ignore this answer
    setResult(null);
    const chosen = filters.map((name) => FILTERS[name]);
    searchRestaurants(Object.assign({ cuisine }, ...chosen)).then(
      (found) => !isOld && setResult(found),
      (problem: Error) => !isOld && onError(problem.message),
    );
    return () => {
      isOld = true;
    };
  }, [cuisine, filters, profile]);

  useEffect(() => {
    if (cuisine !== null) results.current?.scrollIntoView();
  }, [cuisine]);

  function toggleFilter(name: string) {
    const others = filters.filter((other) => other !== name);
    setFilters(others.length < filters.length ? others : [...others, name]);
  }

  return (
    <div className="food-page">
      <Hero busy={tools.busy} happy={happy} still={still} onAsk={onAsk} />

      <section className="page">
        <h2>Or pick what you feel like eating</h2>
        <ul className="cuisines">
          {CUISINES.map(({ name, picture, color, hot }) => (
            <li key={name}>
              <button
                style={{ background: color }}
                aria-pressed={name === cuisine}
                onClick={() => setCuisine(name)}
              >
                {name}
                <span className={hot ? "plate hot" : "plate"}>
                  <img src={`/art/${picture}.png`} alt="" width={96} height={96} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {cuisine !== null && !profile.address && (
        <section className="page" ref={results}>
          <h2>Where should we deliver?</h2>
          <p>Then you see restaurants near you, and when the food arrives.</p>
          <LocationForm profile={profile} onSaved={onProfileSaved} />
        </section>
      )}

      {cuisine !== null && profile.address && (
        <section className="page" ref={results}>
          <h2>
            {cuisine} in {profile.city}
          </h2>
          <div className="filters">
            {Object.keys(FILTERS).map((name) => (
              <button
                key={name}
                aria-pressed={filters.includes(name)}
                onClick={() => toggleFilter(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <p role="status">{describe(result)}</p>
          {result?.restaurants.map(({ restaurant, top_dishes }) => (
            <section key={restaurant.id} className="restaurant">
              <h3>
                {restaurant.name} <span className="facts">rated {restaurant.rating} of 5</span>
              </h3>
              <div className="dishes">
                {top_dishes.map((dish) => (
                  <DishCard
                    key={dish.id}
                    dish={{ ...dish, restaurant_name: restaurant.name }}
                    tools={tools}
                  />
                ))}
              </div>
            </section>
          ))}
        </section>
      )}

      <HowItWorks />
    </div>
  );
}

function describe(result: SearchResult | null): string {
  if (result === null) return "Looking for food near you";
  if (result.message) return result.message;
  const count = result.total_restaurants;
  return count === 1 ? "1 restaurant" : `${count} restaurants, best rated first`;
}
