import type { Profile } from "../../types/types";
import { CITIES, DEFAULT_CITY } from "../../utils/location";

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
  name: null,
  phone: null,
  gender: null,
  avatar: null,
  city: DEFAULT_CITY,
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
      <div className="two-columns">
        <label>
          Your name
          <input
            name="name"
            autoComplete="name"
            required
            maxLength={80}
            value={profile.name ?? ""}
            onChange={(event) => change({ name: event.target.value || null })}
          />
        </label>
        <label>
          Gender
          <select
            name="gender"
            value={profile.gender ?? ""}
            onChange={(event) => change({ gender: event.target.value || null })}
          >
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>
      </div>
      <label>
        Phone number, for the delivery
        <input
          type="tel"
          name="phone"
          autoComplete="tel"
          required
          pattern="(\+91)?[ \-]*[6-9]([ \-]?[0-9]){9}"
          title="A 10-digit Indian mobile number, such as 98765 43210"
          placeholder="98765 43210"
          value={profile.phone ?? ""}
          onChange={(event) => change({ phone: event.target.value || null })}
        />
      </label>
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
