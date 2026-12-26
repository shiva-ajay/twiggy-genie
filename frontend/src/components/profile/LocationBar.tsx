import { useRef } from "react";

import type { Profile } from "../../types/types";
import { LocationForm } from "./LocationForm";

type Props = { profile: Profile; onSaved: (profile: Profile) => void };

// The "Deliver to" button at the top. The browser opens and closes the panel (popover).
export function LocationBar({ profile, onSaved }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  return (
    <div className="location-bar">
      <button popoverTarget="location-panel">
        <span>Deliver to</span>
        <strong>{profile.address ? `${profile.address}, ${profile.city}` : "Choose location"}</strong>
      </button>
      <div id="location-panel" popover="auto" ref={panel}>
        <h2>Where should we deliver?</h2>
        <LocationForm
          key={`${profile.city} ${profile.address}`} // start again after a change elsewhere
          profile={profile}
          onSaved={(changed) => {
            panel.current?.hidePopover();
            onSaved(changed);
          }}
        />
      </div>
    </div>
  );
}
