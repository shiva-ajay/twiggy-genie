import { type FormEvent, useEffect, useState } from "react";

import { getProfile, saveProfile } from "../api";
import { ProfileFields } from "../components/ProfileFields";
import type { Profile } from "../types";

export function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getProfile()
      .then(setProfile)
      .catch((problem: Error) => setError(problem.message));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      setProfile(await saveProfile(profile!));
      setSaved(true);
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  return (
    <main className="form-page">
      <form onSubmit={submit}>
        <h2>Your profile</h2>
        {profile && (
          <>
            <ProfileFields
              profile={profile}
              onChange={(changed) => {
                setProfile(changed);
                setSaved(false);
              }}
            />
            <button className="primary">Save profile</button>
          </>
        )}
        <p role="status">{saved && "Profile saved."}</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
