import { useState } from "react";

import { Icon } from "../shared/Icon";

// What Genie says in each act. The order is the same as the rows of the picture,
// which art/genieShow.mjs draws. In the last act he rests in his pot.
const WORDS = [
  "Hi! Order from me",
  "One more rep!",
  "Mmm, so good!",
  "Want a bite?",
  "Tell me your craving",
  "",
];

// The message button at the bottom right. Genie comes out of his pot, waves, lifts weights,
// eats and tempts you, again and again. CSS plays one act, and then we start the next one.
export function GenieButton({ eatsMeat, onOpen }: { eatsMeat: boolean; onOpen: () => void }) {
  const [act, setAct] = useState(0);

  return (
    <button className="genie-button" aria-label="Order from Genie" onClick={onOpen}>
      {WORDS[act] && (
        <span className="invite">
          <Icon name="genie" />
          {WORDS[act]}
        </span>
      )}
      <span
        key={act} // a new element, so the animation starts from the beginning
        className={eatsMeat ? "show" : "show veg"}
        style={{ backgroundPositionY: `${(act / (WORDS.length - 1)) * 100}%` }}
        onAnimationEnd={() => setAct((act + 1) % WORDS.length)}
      />
    </button>
  );
}
