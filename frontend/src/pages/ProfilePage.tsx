import { type FormEvent, useState } from "react";

import { saveProfileChanges } from "../api/api";
import { AvatarPicker } from "../components/profile/AvatarPicker";
import { ClearCartQuestion } from "../components/profile/ClearCartQuestion";
import { ProfileFields } from "../components/profile/ProfileFields";
import { useStore } from "../store/store";
import type { Profile } from "../types/types";

type Props = {
  saved: Profile;
  still: boolean; // the user has turned the animations off
  onSaved: (profile: Profile) => void;
  onStill: (still: boolean) => void;
  onLogOut: () => void;
};

export function ProfilePage({ saved, still, onSaved, onStill, onLogOut }: Props) {
  const [opened, setOpened] = useState(saved); // before the user changed anything here
  const [profile, setProfile] = useState(saved);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [isAsking, setIsAsking] = useState(false); // whether the cart may be emptied
  const hasCart = useStore((store) => store.cart !== null && store.cart.items.length > 0);

  function change(changed: Profile) {
    setProfile(changed);
    setMessage("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (hasCart && profile.city !== opened.city) setIsAsking(true);
    else save();
  }

  function answer(yes: boolean) {
    setIsAsking(false);
    if (yes) save();
    else change({ ...profile, city: opened.city });
  }

  async function save() {
    setError("");
    setBusy(true);
    try {
      const changed = await saveProfileChanges(opened, profile);
      setOpened(changed);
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
      {isAsking && <ClearCartQuestion city={profile.city} onAnswer={answer} />}
      <label className="checkbox">
        <input type="checkbox" checked={still} onChange={() => onStill(!still)} />
        Turn off animations
      </label>
      <button onClick={onLogOut}>Log out</button>
    </div>
  );
}
