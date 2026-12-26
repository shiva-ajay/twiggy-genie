import type { Profile } from "../../types/types";
import { CITIES } from "../../utils/location";

export const DIETS: Record<string, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Vegetarian, and eggs",
  nonveg: "Everything",
};
export const ALLERGENS: Record<string, string> = {
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  peanut: "Peanut",
  tree_nut: "Tree nuts",
  egg: "Egg",
  shellfish: "Shellfish",
};

export const EMPTY_PROFILE: Profile = {
  city: "Bengaluru",
  diet: "veg",
  allergens: [],
  address: null,
  lat: null,
  lng: null,
  default_budget: null,
};

type Props = { profile: Profile; onChange: (profile: Profile) => void };

// Used by both the sign-up form and the profile page. A new address or city clears the
// saved map location (lat, lng), because that belongs to the old address.
export function ProfileFields({ profile, onChange }: Props) {
  function change(changes: Partial<Profile>) {
    onChange({ ...profile, ...changes });
  }

  function toggleAllergen(name: string) {
    const others = profile.allergens.filter((allergen) => allergen !== name);
    const wasChecked = others.length < profile.allergens.length;
    change({ allergens: wasChecked ? others : [...others, name] });
  }

  return (
    <>
      <label>
        Delivery address
        <textarea
          name="address"
          autoComplete="street-address"
          required
          maxLength={500}
          rows={2}
          value={profile.address ?? ""}
          onChange={(event) =>
            change({ address: event.target.value, lat: null, lng: null })
          }
        />
      </label>
      <div className="two-columns">
        <label>
          City
          <select
            name="city"
            value={profile.city}
            onChange={(event) => change({ city: event.target.value, lat: null, lng: null })}
          >
            {CITIES.map((city) => (
              <option key={city}>{city}</option>
            ))}
          </select>
        </label>
        <label>
          What do you eat?
          <select
            name="diet"
            value={profile.diet}
            onChange={(event) => change({ diet: event.target.value })}
          >
            {Object.entries(DIETS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Allergies</legend>
        <p className="hint">Genie never adds a dish that lists one of these.</p>
        <div className="checkboxes">
          {Object.entries(ALLERGENS).map(([value, label]) => (
            <label key={value}>
              <input
                type="checkbox"
                checked={profile.allergens.includes(value)}
                onChange={() => toggleAllergen(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Budget for one order, in rupees (optional)
        <input
          type="number"
          name="budget"
          inputMode="numeric"
          min={1}
          max={1000000}
          value={profile.default_budget ?? ""}
          onChange={(event) => change({ default_budget: Number(event.target.value) || null })}
        />
      </label>
    </>
  );
}
