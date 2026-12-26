import { lazy, Suspense, useEffect, useState } from "react";

import { getPicture } from "../pictures";
import { Composer } from "./Composer";
import { Genie } from "./Genie";

// Three.js is big, so it loads after the page. Until then, the dish is a normal picture.
const MagicDish = lazy(() => import("./MagicDish"));

// The message box types these by itself, and Genie shows the dish.
const EXAMPLES = [
  { text: "Something spicy under ₹300, in 30 minutes", dish: "Pani Puri" },
  { text: "A masala dosa, please", dish: "Masala Dosa" },
  { text: "Chicken biryani for two", dish: "Hyderabadi Chicken Biryani" },
  { text: "Noodles, but no peanuts", dish: "Veg Hakka Noodles" },
  { text: "Something sweet after dinner", dish: "Gulab Jamun" },
];
const TYPE_MS = 60; // for one letter
const WAIT_MS = 5000; // before the next example, so the dish can turn all the way round

type Props = {
  busy: boolean;
  happy: boolean;
  still: boolean; // no animations
  onAsk: (message: string) => void;
};

// The top of the home page: the message box, Genie, and the dish he shows in its own frame.
export function Hero({ busy, happy, still, onAsk }: Props) {
  const { typed, shown } = useExamples(still);
  const [no3d, setNo3d] = useState(false);
  const { dish } = EXAMPLES[shown];
  const flatDish = <img src={getPicture(dish)} alt="" />;
  return (
    <section className="hero">
      <div className="stage">
        <div className="pitch">
          <h1>Tell Genie what you’re craving</h1>
          <p>
            It finds the dish nearby, checks your allergies, and orders only after your yes.
          </p>
          <Composer busy={busy} placeholder={typed} onSend={onAsk} />
        </div>
        <div className="sun">
          <Genie happy={happy} />
        </div>
        <figure className="wish">
          {still || no3d ? (
            flatDish
          ) : (
            <Suspense fallback={flatDish}>
              <MagicDish dish={dish} onFail={() => setNo3d(true)} />
            </Suspense>
          )}
          <figcaption>{dish}</figcaption>
        </figure>
      </div>
    </section>
  );
}

function useExamples(still: boolean) {
  const [index, setIndex] = useState(0);
  const [length, setLength] = useState(EXAMPLES[0].text.length); // how many letters are typed
  const { text } = EXAMPLES[index];
  const isDone = length === text.length;

  useEffect(() => {
    if (still) return setLength(text.length);
    const timer = setTimeout(
      () => {
        if (!isDone) return setLength(length + 1);
        setIndex((index + 1) % EXAMPLES.length);
        setLength(0);
      },
      isDone ? WAIT_MS : TYPE_MS,
    );
    return () => clearTimeout(timer);
  }, [index, length, still]);

  // The old dish stays until the new wish is typed.
  const shown = isDone ? index : (index + EXAMPLES.length - 1) % EXAMPLES.length;
  return { typed: text.slice(0, length), shown };
}
