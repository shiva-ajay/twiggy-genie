import { type FormEvent, useState } from "react";

import { logIn, signUp } from "../api/api";
import { Genie } from "../components/genie/Genie";
import { AvatarPicker } from "../components/profile/AvatarPicker";
import { EMPTY_PROFILE, ProfileFields } from "../components/profile/ProfileFields";

// Only hides the link. The backend refuses signups by itself.
const SIGNUP_OPEN = import.meta.env.VITE_SIGNUP_OPEN === "true";

type Props = {
  reason: string; // such as "Log in to talk to Genie."
  onLogin: (token: string) => void;
  onBack: () => void;
};

export function LoginPage({ reason, onLogin, onBack }: Props) {
  const [isNew, setIsNew] = useState(false); // new = signing up
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const account = isNew
        ? await signUp(email, password, profile)
        : await logIn(email, password);
      onLogin(account.token);
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="form-page">
      <Genie />
      <h1>Twiggy Genie</h1>
      <p>{reason}</p>

      <form onSubmit={submit}>
        <h2>{isNew ? "Create your account" : "Log in"}</h2>
        <label>
          Email
          <input
            type="email"
            id="email"
            name="email"
            autoComplete="username"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password{isNew && " (at least 8 characters)"}
          <input
            type={showPassword ? "text" : "password"}
            id={isNew ? "new-password" : "current-password"}
            name={isNew ? "new-password" : "current-password"}
            autoComplete={isNew ? "new-password" : "current-password"}
            required
            minLength={isNew ? 8 : undefined}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={() => setShowPassword(!showPassword)}
          />
          Show password
        </label>
        {isNew && (
          <>
            <AvatarPicker
              chosen={profile.avatar}
              onChoose={(avatar) => setProfile({ ...profile, avatar })}
            />
            <ProfileFields profile={profile} onChange={setProfile} />
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy} aria-busy={busy}>
          {isNew ? "Create account" : "Log in"}
        </button>
      </form>

      <button className="link" onClick={onBack}>
        Back to the food
      </button>
      {SIGNUP_OPEN && (
        <button
          className="link"
          onClick={() => {
            setIsNew(!isNew);
            setError("");
          }}
        >
          {isNew ? "I already have an account" : "I'm new here. Create an account"}
        </button>
      )}
    </main>
  );
}
