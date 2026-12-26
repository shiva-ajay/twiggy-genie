import { lazy, Suspense, useEffect, useState } from "react";

import { getPicture } from "../../data/pictures";
import { Composer } from "../genie/Composer";
import { Genie } from "../genie/Genie";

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
  dishNames: string[] | null; // what this user can eat; null = not known yet
  onAsk: (message: string) => void;
};

// The top of the home page: the message box, Genie, and the dish he shows in its own frame.
export function Hero({ busy, happy, still, dishNames, onAsk }: Props) {
  // Never show a dish that the user is allergic to.
  const good = EXAMPLES.filter(({ dish }) => dishNames?.includes(dish));
  // If none of them fits, use the first dish that does. It has no 3D model, only a picture.
  const other = dishNames?.[0] ?? "Masala Dosa";
  const examples = good.length > 0 ? good : [{ text: `${other}, please`, dish: other }];
  const { typed, shown } = useExamples(examples, still);
  const [no3d, setNo3d] = useState(false);
  const { dish } = examples[shown];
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
        <figure className={dishNames ? "wish" : "wish waiting"}>
          {still || no3d || good.length === 0 ? (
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

function useExamples(examples: typeof EXAMPLES, still: boolean) {
  const [count, setCount] = useState(0);
  const index = count % examples.length; // the list can get shorter
  const [length, setLength] = useState(examples[0].text.length); // how many letters are typed
  const { text } = examples[index];
  const isDone = length >= text.length;

  useEffect(() => {
    if (still) return setLength(text.length);
    const timer = setTimeout(
      () => {
        if (!isDone) return setLength(length + 1);
        setCount(index + 1);
        setLength(0);
      },
      isDone ? WAIT_MS : TYPE_MS,
    );
    return () => clearTimeout(timer);
  }, [text, length, still]);

  // The old dish stays until the new wish is typed.
  const shown = isDone ? index : (index + examples.length - 1) % examples.length;
  return { typed: text.slice(0, length), shown };
}
