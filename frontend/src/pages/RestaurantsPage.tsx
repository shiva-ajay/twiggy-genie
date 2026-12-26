import { type FormEvent, useState } from "react";

import { RestaurantList } from "../components/food/RestaurantList";
import { LocationForm } from "../components/profile/LocationForm";
import { useStore } from "../store/store";
import type { Profile } from "../types/types";

// What each button adds to the search.
const FILTERS: Record<string, Record<string, string>> = {
  "Under 30 min": { max_eta_minutes: "30" },
  "Under ₹300": { max_price: "300" },
  Spicy: { min_spice: "3" },
  "Veg only": { veg_only: "true" },
  "Rated 4 or more": { min_rating: "4" },
};

const SORTS = { rating: "Best rated", time: "Fastest", price: "Lowest price" };

type Props = {
  search: string; // "dish=Dosa", "cuisine=Chinese", "query=paneer" or "list=all"
  onProfileSaved: (profile: Profile) => void;
};

export function RestaurantsPage({ search, onProfileSaved }: Props) {
  const profile = useStore((store) => store.profile)!; // HomePage waits for it
  const [chosen, setChosen] = useState<string[]>([]);
  const [sort, setSort] = useState("rating");

  const { list: _, ...wanted } = Object.fromEntries(new URLSearchParams(search));
  const title = wanted.dish ?? wanted.cuisine ?? wanted.query ?? "All restaurants";
  const filters = Object.assign({ sort }, wanted, ...chosen.map((name) => FILTERS[name]));

  function toggle(name: string) {
    const others = chosen.filter((other) => other !== name);
    setChosen(others.length < chosen.length ? others : [...others, name]);
  }

  function searchFor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const words = String(new FormData(event.currentTarget).get("query")).trim();
    location.hash = words ? String(new URLSearchParams({ query: words })) : "list=all";
  }

  return (
    <section className="page">
      <a href="#">Back to the start</a>
      <h2>
        {title} in {profile.city}
      </h2>
      {profile.address ? (
        <>
          <form className="search" role="search" onSubmit={searchFor}>
            <input
              name="query"
              type="search"
              maxLength={100}
              defaultValue={wanted.query}
              placeholder="A dish or restaurant"
              aria-label="Search for a dish or restaurant"
            />
            <button className="primary">Search</button>
          </form>
          <div className="filters">
            {Object.keys(FILTERS).map((name) => (
              <button key={name} aria-pressed={chosen.includes(name)} onClick={() => toggle(name)}>
                {name}
              </button>
            ))}
            <label>
              Show first{" "}
              <select value={sort} onChange={(event) => setSort(event.target.value)}>
                {Object.entries(SORTS).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <RestaurantList
            key={JSON.stringify([filters, profile])} // a new search starts a new list
            filters={filters}
            search={search}
          />
        </>
      ) : (
        <>
          <p>Where should we deliver? Then you see restaurants near you, and when food arrives.</p>
          <LocationForm profile={profile} onSaved={onProfileSaved} />
        </>
      )}
    </section>
  );
}
