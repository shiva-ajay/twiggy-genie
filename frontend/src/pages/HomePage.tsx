import { useEffect, useState } from "react";

import { addDish, cancelOrder, getCart, getOrders, getProfile, setQuantity } from "../api";
import { CartDrawer } from "../components/CartDrawer";
import { CartPanel } from "../components/CartPanel";
import type { CartTools } from "../components/DishCard";
import { GenieButton } from "../components/GenieButton";
import { LocationBar } from "../components/LocationBar";
import { LocationForm } from "../components/LocationForm";
import { OrderList } from "../components/OrderList";
import { SwitchCartDialog } from "../components/SwitchCartDialog";
import { type Tab, Tabs } from "../components/Tabs";
import { flyToCart } from "../flyToCart";
import type { Cart, Dish, OrderSummary, Profile } from "../types";
import { useChat } from "../useChat";
import { FoodPage } from "./FoodPage";
import { GeniePage } from "./GeniePage";
import { ProfilePage } from "./ProfilePage";

const FINISHED = ["DELIVERED", "CANCELLED"];
const ORDER_REFRESH_MS = 5000;
const HAPPY_MS = 1500;

type NewDish = { dish: Dish; excludeAllergens: string[] };

export function HomePage({ onLogOut }: { onLogOut: () => void }) {
  const [tab, setTab] = useState<Tab>("food");
  const [cartOpen, setCartOpen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState("");
  const [happy, setHappy] = useState(false); // Genie cheers for a moment
  const [still, setStill] = useState(localStorage.getItem("twiggy-still") === "yes");
  // The user's message, kept while Genie asks where to deliver.
  const [waitingMessage, setWaitingMessage] = useState<string | null>(null);
  // A dish from another restaurant, kept while we ask about the old cart.
  const [otherDish, setOtherDish] = useState<NewDish | null>(null);
  const chat = useChat({ onCart: setCart, onOrderPlaced: cheer, onError: setError });

  // ---------- Loading ----------

  // Runs an action, and shows its error if it fails.
  async function attempt(action: () => Promise<void>) {
    setError("");
    try {
      await action();
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  async function refresh() {
    const [newCart, newOrders] = await Promise.all([getCart(), getOrders()]);
    setCart(newCart);
    setOrders(newOrders);
  }

  useEffect(() => {
    attempt(async () => {
      setProfile(await getProfile());
      await Promise.all([refresh(), chat.loadConversations()]);
    });
  }, []);

  // Follow the order's status until it is delivered.
  const currentOrder = orders.find((order) => !FINISHED.includes(order.status));
  const isDelivering = currentOrder !== undefined;
  useEffect(() => {
    if (!isDelivering) return;
    const timer = setInterval(() => {
      getOrders().then(setOrders, () => {}); // if it fails, the next one may work
    }, ORDER_REFRESH_MS);
    return () => clearInterval(timer);
  }, [isDelivering]);

  useEffect(() => {
    document.documentElement.classList.toggle("still", still);
    localStorage.setItem("twiggy-still", still ? "yes" : "no");
  }, [still]);

  const noMotion = still || matchMedia("(prefers-reduced-motion: reduce)").matches;

  function cheer() {
    setHappy(true);
    setTimeout(() => setHappy(false), HAPPY_MS);
  }

  // ---------- Talking to Genie ----------

  // Genie needs to know where to deliver before it can search, so it asks that first.
  function ask(message: string) {
    setCartOpen(false);
    setTab("genie");
    if (profile?.address) sendMessage(message);
    else setWaitingMessage(message);
  }

  async function sendMessage(message: string) {
    setError("");
    await chat.send(message);
    // Not with attempt(): that would hide an error from the chat.
    await refresh().catch((problem: Error) => setError(problem.message));
  }

  function openChat(id: string | null) {
    setWaitingMessage(null);
    attempt(() => chat.open(id));
  }

  // ---------- Cart, orders and profile ----------

  function add(dish: Dish, excludeAllergens: string[], replaceCart = false) {
    const isOtherRestaurant =
      cart !== null && cart.items.length > 0 && cart.restaurant_name !== dish.restaurant_name;
    if (isOtherRestaurant && !replaceCart) return setOtherDish({ dish, excludeAllergens });
    attempt(async () => {
      chat.forgetOrder();
      setCart(await addDish(dish.id, excludeAllergens, replaceCart));
      cheer();
      if (!noMotion) flyToCart(dish.id);
    });
  }

  function changeQuantity(dishId: string, quantity: number) {
    attempt(async () => {
      chat.forgetOrder();
      setCart(await setQuantity(dishId, quantity));
    });
  }

  function cancel(id: string) {
    attempt(async () => {
      await cancelOrder(id);
      setOrders(await getOrders());
    });
  }

  function handleProfileSaved(changed: Profile) {
    setProfile(changed);
    chat.forgetOrder();
    if (waitingMessage !== null && changed.address) {
      setWaitingMessage(null);
      sendMessage(waitingMessage);
    } else {
      attempt(refresh); // the cart's problems and warnings may be different now
    }
  }

  // ---------- The page ----------

  const dishCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const errorBox = error && (
    <p className="error box" role="alert">
      {error}
      <button onClick={() => setError("")}>Close</button>
    </p>
  );
  const cartAndOrders = (
    <>
      <CartPanel
        cart={cart}
        busy={chat.busy}
        onSetQuantity={changeQuantity}
        onOrder={() => ask("I'd like to order what's in my cart")}
      />
      <OrderList orders={orders} onCancel={cancel} />
    </>
  );
  const tools: CartTools = { cart, busy: chat.busy, onAdd: add, onSetQuantity: changeQuantity };

  return (
    <div className="home">
      <header className="top">
        <p className="brand">
          <img src="/art/icon.png" alt="" width={56} height={56} />
          <span>Twiggy Genie</span>
        </p>
        {profile && <LocationBar profile={profile} onSaved={handleProfileSaved} />}
      </header>
      <Tabs
        open={tab}
        dishCount={dishCount}
        onOpen={(name) => (name === "cart" ? setCartOpen(true) : setTab(name))}
      />

      <main>
        {profile && (
          <>
            {/* Hidden, not removed, so the search is still there when you come back. */}
            <div className="tab-page" hidden={tab !== "food"}>
              <FoodPage
                profile={profile}
                tools={tools}
                happy={happy}
                still={noMotion}
                onAsk={ask}
                onProfileSaved={handleProfileSaved}
                onError={setError}
              />
            </div>
            {tab === "genie" && (
              <GeniePage
                chat={chat}
                tools={tools}
                waitingMessage={waitingMessage}
                locationForm={<LocationForm profile={profile} onSaved={handleProfileSaved} />}
                onSend={ask}
                onOpen={openChat}
              />
            )}
            {tab === "profile" && (
              <div className="tab-page">
                <ProfilePage
                  saved={profile}
                  still={still}
                  onSaved={handleProfileSaved}
                  onStill={setStill}
                  onLogOut={onLogOut}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Beside the chat on computers, so you see the cart change while Genie works. */}
      {tab === "genie" && (dishCount > 0 || orders.length > 0) && <aside>{cartAndOrders}</aside>}
      {tab === "food" && (dishCount > 0 || currentOrder) && (
        <button className="cart-bar primary" onClick={() => setCartOpen(true)}>
          {dishCount > 0
            ? `${dishCount === 1 ? "1 dish" : `${dishCount} dishes`}, ₹${cart?.total}`
            : `Your order arrives in about ${currentOrder?.minutes_left} min`}
          <span>{dishCount > 0 ? "View cart" : "Track it"}</span>
        </button>
      )}

      {tab === "food" && profile && (
        <GenieButton eatsMeat={profile.diet === "nonveg"} onOpen={() => setTab("genie")} />
      )}

      {cartOpen && (
        <CartDrawer onClose={() => setCartOpen(false)}>
          {errorBox}
          {cartAndOrders}
        </CartDrawer>
      )}
      {!cartOpen && errorBox}
      {otherDish && cart && (
        <SwitchCartDialog
          cart={cart}
          dish={otherDish.dish}
          onKeep={() => setOtherDish(null)}
          onSwitch={() => {
            setOtherDish(null);
            add(otherDish.dish, otherDish.excludeAllergens, true);
          }}
        />
      )}
    </div>
  );
}
