import { RestaurantCard } from "../components/food/RestaurantCard";
import { Hero } from "../components/home/Hero";
import { HowItWorks } from "../components/home/HowItWorks";
import { ALLERGENS, DIETS } from "../components/profile/ProfileFields";
import { Loading, RestaurantSkeletons, TileSkeletons } from "../components/shared/Skeleton";
import { CUISINES } from "../data/cuisines";
import { getPicture } from "../data/pictures";
import { useLoad } from "../hooks/useLoad";
import { useStore } from "../store/store";
import type { Choices, Profile } from "../types/types";

// Each one finds the dishes with this word in their name.
const DISHES = [
  { word: "Dosa", picture: "Masala Dosa" },
  { word: "Biryani", picture: "Hyderabadi Chicken Biryani" },
  { word: "Noodles", picture: "Veg Hakka Noodles" },
  { word: "Paneer", picture: "Paneer Butter Masala" },
  { word: "Idli", picture: "Idli Sambar" },
  { word: "Chicken", picture: "Butter Chicken" },
  { word: "Thali", picture: "Veg Thali" },
  { word: "Fried Rice", picture: "Schezwan Fried Rice" },
  { word: "Pani Puri", picture: "Pani Puri" },
  { word: "Pav Bhaji", picture: "Pav Bhaji" },
  { word: "Salad", picture: "Quinoa Salad" },
  { word: "Gulab Jamun", picture: "Gulab Jamun" },
  { word: "Vada", picture: "Medu Vada" },
  { word: "Manchurian", picture: "Veg Manchurian" },
  { word: "Kathi Roll", picture: "Chicken Kathi Roll" },
  { word: "Paratha", picture: "Aloo Paratha" },
  { word: "Chole Bhature", picture: "Chole Bhature" },
  { word: "Rasmalai", picture: "Rasmalai" },
  { word: "Fish", picture: "Fish Fry" },
  { word: "Khichdi", picture: "Millet Khichdi" },
];
const DISHES_SHOWN = 12; // two full rows
const COLORS = ["#c5f0d1", "#ffedb8", "#ffd0c5", "#cfebff", "#e7dafe", "#ffe0bc", "#c8f2ef"];
const SUGGESTIONS = 6;
const OR_LIST = new Intl.ListFormat("en-GB", { type: "disjunction" }); // "dairy, egg or soy"

type Props = {
  busy: boolean;
  happy: boolean;
  still: boolean;
  isGuest: boolean;
  onAsk: (message: string) => void;
  onConnect: () => void; // opens the page about Claude and Cursor
};

// The start page. Its links open RestaurantsPage and MenuPage (see usePlace.ts).
export function FoodPage({ busy, happy, still, isGuest, onAsk, onConnect }: Props) {
  const profile = useStore((store) => store.profile); // null = loading
  const home = useStore((store) => store.home);
  const foodVersion = useStore((store) => store.foodVersion);
  const loadHome = useStore((store) => store.loadHome);
  const { error, retry } = useLoad(loadHome, [foodVersion]);

  const choices = home?.choices ?? null;
  const suggested = home?.suggested ?? [];
  const isLoading = choices === null && !error;
  const dishes = DISHES.filter(({ word }) => findDish(choices, word)).slice(
    0,
    DISHES_SHOWN,
  );
  const cuisines = CUISINES.filter(({ name }) => choices?.cuisines.includes(name));
  return (
    <div className="food-page">
      <Hero
        busy={busy}
        happy={happy}
        still={still}
        dishNames={choices?.dishes ?? null}
        onAsk={onAsk}
      />

      <section className="page">
        <h2>Pick a dish</h2>
        <p>
          {isGuest && "All kinds of food. Log in to see only what suits your diet and allergies."}
          {!isGuest && (profile ? describeProfile(profile) : "Checking your diet and allergies")}
        </p>
        {error && (
          <div className="error box" role="alert">
            {error}
            <button onClick={retry}>Try again</button>
          </div>
        )}
        {isLoading && <TileSkeletons count={DISHES_SHOWN} kind="dish-links" />}
        <ul className="dish-links">
          {dishes.map(({ word, picture }, index) => (
            <li key={word}>
              <a href={`#dish=${encodeURIComponent(word)}`}>
                <span style={{ background: COLORS[index % COLORS.length] }}>
                  <img
                    // Chicken biryani for some people, veg biryani for others.
                    src={getPicture(
                      choices?.dishes.includes(picture) ? picture : findDish(choices, word)!,
                    )}
                    alt=""
                    width={96}
                    height={96}
                  />
                </span>
                {word}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="page">
        <h2>Pick a kind of food</h2>
        {isLoading && <TileSkeletons count={CUISINES.length} kind="cuisines" />}
        <ul className="cuisines">
          {cuisines.map(({ name, picture, color, hot }) => (
            <li key={name}>
              <a style={{ background: color }} href={`#cuisine=${encodeURIComponent(name)}`}>
                {name}
                <span className={hot ? "plate hot" : "plate"}>
                  <img src={`/art/${picture}.png`} alt="" width={96} height={96} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {isLoading && (
        <section className="suggested">
          <div className="page">
            <h2>Suggested for you</h2>
            <Loading text="Looking for the best rated restaurants" />
            <RestaurantSkeletons count={SUGGESTIONS} />
          </div>
        </section>
      )}
      {profile && choices && suggested.length > 0 && (
        <section className="suggested">
          <div className="page">
            <h2>Suggested for you in {profile.city}</h2>
            <p>The best rated restaurants that are open now and have food you can eat.</p>
            <ul className="shops">
              {suggested.map((result) => (
                <li key={result.restaurant.id}>
                  <RestaurantCard result={result} />
                </li>
              ))}
            </ul>
            <a className="button primary" href="#list=all">
              See all restaurants
            </a>
          </div>
        </section>
      )}

      <HowItWorks onConnect={onConnect} />
    </div>
  );
}

function findDish(choices: Choices | null, word: string): string | undefined {
  return choices?.dishes.find((name) => name.includes(word));
}

// Says "listed", because we only know the allergens that the restaurant lists.
function describeProfile({ diet, allergens }: Profile): string {
  const names = allergens.map((name) => ALLERGENS[name].toLowerCase());
  const food = diet === "nonveg" ? "All kinds of food" : `${DIETS[diet]} food`;
  if (names.length === 0) return `${food}, as in your profile.`;
  return `${food} with no ${OR_LIST.format(names)} listed, as in your profile.`;
}
