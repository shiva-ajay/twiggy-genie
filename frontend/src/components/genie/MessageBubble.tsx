import { type ReactNode, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";

import { useTyping } from "../../hooks/useTyping";
import type { Dish, Message, RestaurantResult, ToolCall } from "../../types/types";
import { type CartTools, DishCard } from "../food/DishCard";
import { RestaurantCard } from "../food/RestaurantCard";

// What to show while a tool is running, and after it.
const TOOL_NAMES: Record<string, [string, string]> = {
  search_restaurants: ["Searching restaurants", "Searched restaurants"],
  get_menu: ["Reading the menu", "Read the menu"],
  add_to_cart: ["Changing your cart", "Changed your cart"],
  save_allergy: ["Saving your allergy", "Saved the allergy in your profile"],
  view_cart: ["Checking your cart", "Checked your cart"],
  preview_order: ["Preparing the order", "Prepared the order"],
  place_order: ["Placing the order", "Placed the order"],
  track_order: ["Checking the order", "Checked the order"],
  cancel_order: ["Cancelling the order", "Cancelled the order"],
};
// Other errors are written for the AI, with instructions that the user must not see.
const ERRORS_FOR_USERS = [
  "ALLERGEN_BLOCKED",
  "DIET_BLOCKED",
  "RESTAURANT_CLOSED",
  "TOO_FAR_TO_DELIVER",
  "QUANTITY_TOO_HIGH",
  "CANNOT_CANCEL",
  "CART_EMPTY",
];
const CARDS_SHOWN = 2; // fewer choices are easier; the others are behind a button
const MAX_CARDS = 6;
const RESTAURANTS_SHOWN = 5;

type Props = {
  message: Message;
  tools: CartTools;
  children?: ReactNode; // the yes and no buttons, when Genie is waiting for an answer
};

export function MessageBubble({ message, tools, children }: Props) {
  const { shown, isTyping } = useTyping(message.content);
  const replyBox = useRef<HTMLDivElement>(null);

  // Keep the newest words in view while the reply grows. The cards below it don't scroll the
  // page, because on a phone they would push the reply away.
  useEffect(() => {
    replyBox.current?.scrollIntoView({ block: "end" });
  }, [shown, isTyping]);

  if (message.role === "user") {
    return <li className="message user">{message.content}</li>;
  }

  // When a dish is from another restaurant, Genie's question already says so.
  const calls = (message.tool_trace ?? []).filter(
    (call) => !call.error?.startsWith("CART_RESTAURANT_CONFLICT"),
  );
  const isThinking = message.content === "" && calls.every((call) => call.ok !== undefined);
  const search = calls.findLast((call) => call.dishes?.length || call.restaurants?.length);
  // Once Genie shows an order, more dishes would only distract.
  const hasOrder = calls.some((call) => call.tool === "preview_order" && call.ok);
  return (
    <li className="message from-genie">
      <img className="face" src="/art/icon.png" alt="Genie" width={56} height={56} />
      <div>
        <ul className="steps" aria-label="What Genie did">
          {calls.map((call, index) => (
            <li key={index} className={getState(call)}>
              {describe(call)}
            </li>
          ))}
          {isThinking && <li className="running">Thinking</li>}
        </ul>
        {message.content && (
          <div className={children ? "reply box" : "reply"} ref={replyBox}>
            {/* No links or images: the AI's text must not load anything from other sites. */}
            <Markdown disallowedElements={["a", "img"]} unwrapDisallowed>
              {shown}
            </Markdown>
            {!isTyping && children}
          </div>
        )}
        {search && !hasOrder && message.content && !isTyping && (
          search.restaurants ? (
            <FoundRestaurants restaurants={search.restaurants} tools={tools} />
          ) : (
            <FoundDishes search={search} reply={message.content} tools={tools} />
          )
        )}
      </div>
    </li>
  );
}

type FoundRestaurantsProps = { restaurants: RestaurantResult[]; tools: CartTools };

function FoundRestaurants({ restaurants, tools }: FoundRestaurantsProps) {
  const [showAll, setShowAll] = useState(false);
  const hidden = restaurants.length - RESTAURANTS_SHOWN;
  return (
    <>
      <div className="shops">
        {restaurants.slice(0, showAll ? undefined : RESTAURANTS_SHOWN).map((result) => (
          <RestaurantCard key={result.restaurant.id} result={result} onOpen={tools.onOpenMenu} />
        ))}
      </div>
      {hidden > 0 && !showAll && (
        <button onClick={() => setShowAll(true)}>Show {hidden} more</button>
      )}
    </>
  );
}

type FoundDishesProps = { search: ToolCall; reply: string; tools: CartTools };

function FoundDishes({ search, reply, tools }: FoundDishesProps) {
  const [showAll, setShowAll] = useState(false);
  // The dishes that Genie means come first. "Idli (Combo)" for ₹90 has three clues: idli, combo
  // and ₹90. The price also helps when the reply is in Telugu or Hindi.
  const text = reply.toLowerCase();
  function countClues(dish: Dish) {
    const [name, size] = dish.name.toLowerCase().replace(")", "").split(" (");
    const clues = [name, size, `₹${dish.price}`];
    return clues.filter((clue) => clue && text.includes(clue)).length;
  }
  const found = search.dishes ?? [];
  const dishes = found.toSorted((a, b) => countClues(b) - countClues(a)).slice(0, MAX_CARDS);
  const hidden = dishes.length - CARDS_SHOWN;
  return (
    <>
      <div className="dishes">
        {dishes.slice(0, showAll ? undefined : CARDS_SHOWN).map((dish) => (
          <DishCard
            key={dish.id}
            dish={dish}
            tools={tools}
            excludeAllergens={search.exclude_allergens}
            showRestaurant
          />
        ))}
      </div>
      {hidden > 0 && !showAll && (
        <button onClick={() => setShowAll(true)}>Show {hidden} more</button>
      )}
    </>
  );
}

function getState(call: ToolCall): string {
  if (call.ok === undefined) return "running";
  return call.ok ? "done" : "refused";
}

function describe(call: ToolCall): string {
  const [running, done] = TOOL_NAMES[call.tool] ?? [call.tool, call.tool];
  if (call.ok === undefined) return running;
  if (call.ok) return done;
  // An error looks like "ALLERGEN_BLOCKED: Lemon Rice can't be ordered".
  const error = call.error ?? "";
  const code = error.split(":")[0];
  if (!ERRORS_FOR_USERS.includes(code)) return `${running}: that didn’t work`;
  return `Refused: ${error.slice(code.length + 2)}`;
}
