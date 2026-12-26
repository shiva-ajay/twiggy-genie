import { type FormEvent, useState } from "react";

import { saveProfile } from "../../api/api";
import type { Profile } from "../../types/types";
import { CITIES, findCity, getCurrentPlace } from "../../utils/location";

type Props = { profile: Profile; onSaved: (profile: Profile) => void };

// Used at the top of the page, and in the chat when Genie asks where to deliver.
export function LocationForm({ profile, onSaved }: Props) {
  const [city, setCity] = useState(profile.address ? profile.city : ""); // "" = not chosen
  const [address, setAddress] = useState(profile.address ?? "");
  const [place, setPlace] = useState({ lat: profile.lat, lng: profile.lng });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  // Runs an action, and shows its error if it fails.
  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (problem) {
      setMessage((problem as Error).message);
    }
    setBusy(false);
  }

  async function useCurrentLocation() {
    const found = await getCurrentPlace();
    const foundCity = findCity(found.lat, found.lng);
    if (!foundCity) {
      throw new Error(`We don't deliver where you are yet. We're in ${CITIES.join(", ")}.`);
    }
    setPlace(found);
    setCity(foundCity);
    setMessage(`You're in ${foundCity}. Now add your street and house number.`);
  }

  function changeCity(newCity: string) {
    setCity(newCity);
    setPlace({ lat: null, lng: null }); // the old place may be in another city
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    attempt(async () => onSaved(await saveProfile({ ...profile, ...place, city, address })));
  }

  return (
    <form className="location-form" onSubmit={submit}>
      <button type="button" disabled={busy} onClick={() => attempt(useCurrentLocation)}>
        Use my current location
      </button>
      <p className="hint">Only used to find your city and work out delivery times.</p>
      <label>
        City
        <select required value={city} onChange={(event) => changeCity(event.target.value)}>
          <option value="" disabled>
            Choose your city
          </option>
          {CITIES.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        Street and house number
        <input
          autoComplete="street-address"
          required
          maxLength={500}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </label>
      <p role="status">{message}</p>
      <button className="primary" disabled={busy} aria-busy={busy}>
        Deliver here
      </button>
    </form>
  );
}
