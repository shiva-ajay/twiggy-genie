import { type FormEvent, useState } from "react";

import { saveProfile } from "../api/api";
import { AvatarPicker } from "../components/profile/AvatarPicker";
import { ProfileFields } from "../components/profile/ProfileFields";
import type { Profile } from "../types/types";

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
  const [busy, setBusy] = useState(false);

  function change(changed: Profile) {
    setProfile(changed);
    setMessage("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const changed = await saveProfile(profile);
      setProfile(changed); // the backend tidies the name and phone number
      onSaved(changed);
      setMessage("Profile saved.");
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="form-page">
      <form onSubmit={submit}>
        <header className="me">
          <AvatarPicker
            chosen={profile.avatar}
            onChoose={(avatar) => change({ ...profile, avatar })}
          />
          <div>
            <h1>{profile.name ?? "Your profile"}</h1>
            <p>Genie knows all of this, except your phone number and address.</p>
          </div>
        </header>
        <ProfileFields profile={profile} onChange={change} />
        <button className="primary" disabled={busy} aria-busy={busy}>
          Save profile
        </button>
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
