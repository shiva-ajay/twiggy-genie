import { type FormEvent, useState } from "react";

import { saveProfile } from "../api";
import { ProfileFields } from "../components/ProfileFields";
import type { Profile } from "../types";

type Props = {
  saved: Profile;
  still: boolean; // the user has turned the animations off
  onSaved: (profile: Profile) => void;
  onStill: (still: boolean) => void;
  onLogOut: () => void;
};

export function ProfilePage({ saved, still, onSaved, onStill, onLogOut }: Props) {
  const [profile, setProfile] = useState(saved);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      onSaved(await saveProfile(profile));
      setMessage("Profile saved.");
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  return (
    <div className="form-page">
      <form onSubmit={submit}>
        <h1>Your profile</h1>
        <p>Genie uses this for every search and order.</p>
        <ProfileFields
          profile={profile}
          onChange={(changed) => {
            setProfile(changed);
            setMessage("");
          }}
        />
        <button className="primary">Save profile</button>
        <p role="status">{message}</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
      <label className="checkbox">
        <input type="checkbox" checked={still} onChange={() => onStill(!still)} />
        Turn off animations
      </label>
      <button onClick={onLogOut}>Log out</button>
    </div>
  );
}
