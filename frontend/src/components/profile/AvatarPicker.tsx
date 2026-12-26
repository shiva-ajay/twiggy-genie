import { type PointerEvent, useState } from "react";

import { AVATARS } from "../../data/avatars";
import { Icon } from "../shared/Icon";

// The picture has two halves: eyes open and eyes closed. styles.css makes them blink.
export function Avatar({ name }: { name: string }) {
  return (
    <span
      className="avatar"
      style={{ backgroundImage: `url(/art/${name}.png)` }}
      aria-hidden="true"
    />
  );
}

type Props = { chosen: string | null; onChoose: (name: string) => void };

// Shows your picture. The others appear when the mouse is over it, or after a tap.
export function AvatarPicker({ chosen, onChoose }: Props) {
  const [open, setOpen] = useState(false);

  // A finger also "enters" the picture, just before its tap, so only listen to a mouse.
  const openForMouse = (event: PointerEvent, isOver: boolean) =>
    event.pointerType === "mouse" && setOpen(isOver);

  function chooseRandom() {
    const others = Object.keys(AVATARS).filter((name) => name !== chosen);
    onChoose(others[Math.floor(Math.random() * others.length)]);
  }

  return (
    <div
      className="avatar-picker"
      onPointerEnter={(event) => openForMouse(event, true)}
      onPointerLeave={(event) => openForMouse(event, false)}
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
    >
      <button
        type="button"
        className="my-avatar"
        aria-label="Change your profile picture"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {chosen ? <Avatar name={chosen} /> : <Icon name="profile" />}
        <span>{chosen ? "Change" : "Choose"}</span>
      </button>

      {open && (
        <fieldset className="box">
          <legend className="visually-hidden">Profile picture</legend>
          <div className="avatars">
            {Object.entries(AVATARS).map(([name, description]) => (
              <label key={name}>
                <input
                  type="radio"
                  name="avatar"
                  aria-label={description}
                  checked={name === chosen}
                  onChange={() => onChoose(name)}
                />
                <Avatar name={name} />
              </label>
            ))}
          </div>
          <div className="buttons">
            <button type="button" onClick={chooseRandom}>
              Pick one for me
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
