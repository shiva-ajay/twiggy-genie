import { useEffect, useRef, useState } from "react";

import { addDish, cancelOrder, setQuantity } from "../api/api";
import { CartDrawer } from "../components/cart/CartDrawer";
import { CartPanel } from "../components/cart/CartPanel";
import { OrderList } from "../components/cart/OrderList";
import type { CartTools } from "../components/food/DishCard";
import { GenieButton } from "../components/genie/GenieButton";
import { LocationBar } from "../components/profile/LocationBar";
import { LocationForm } from "../components/profile/LocationForm";
import { Loading, MenuSkeleton, RestaurantSkeletons } from "../components/shared/Skeleton";
import { type Tab, Tabs } from "../components/shared/Tabs";
import { useChat } from "../hooks/useChat";
import { readPlace, usePlace } from "../hooks/usePlace";
import { useStore } from "../store/store";
import type { Dish, Profile } from "../types/types";
import { flyToCart } from "../utils/flyToCart";
import { FoodPage } from "./FoodPage";
import { GeniePage } from "./GeniePage";
import { MenuPage } from "./MenuPage";
import { ProfilePage } from "./ProfilePage";
import { RestaurantsPage } from "./RestaurantsPage";

const FINISHED = ["DELIVERED", "CANCELLED"];
const ORDER_REFRESH_MS = 5000;
const HAPPY_MS = 1500;

export function HomePage({ onLogOut }: { onLogOut: () => void }) {
  const [tab, setTab] = useState<Tab>("food");
  const place = usePlace();
  const { search, restaurantId } = readPlace(place);
  const [cartOpen, setCartOpen] = useState(false);
  const { profile, cart, orders } = useStore();
  const { setProfile, setCart, loadProfile, loadCart, loadOrders } = useStore();
  const [error, setError] = useState("");
  const [happy, setHappy] = useState(false); // Genie cheers for a moment
  const [still, setStill] = useState(localStorage.getItem("twiggy-still") === "yes");
  // The user's message, kept while Genie asks where to deliver.
  const [waitingMessage, setWaitingMessage] = useState<string | null>(null);
  // A dish from another restaurant, while we ask whether to replace the cart.
  const [otherDish, setOtherDish] = useState<{ dish: Dish; avoid: string[] } | null>(null);
  const isSaving = useRef(false); // the cart is being changed
  const [savingDish, setSavingDish] = useState<string | null>(null);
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
    await Promise.all([loadCart(), loadOrders()]);
  }

  function load() {
    attempt(async () => {
      await loadProfile();
      await Promise.all([refresh(), chat.loadConversations()]);
    });
  }

  useEffect(load, []);

  // Follow the order's status until it is delivered.
  const currentOrder = orders.find((order) => !FINISHED.includes(order.status));
  const isDelivering = currentOrder !== undefined;
  useEffect(() => {
    if (!isDelivering) return;
    const timer = setInterval(() => {
      loadOrders().catch(() => {}); // if it fails, the next one may work
    }, ORDER_REFRESH_MS);
    return () => clearInterval(timer);
  }, [isDelivering]);

  useEffect(() => {
    document.documentElement.classList.toggle("still", still);
    localStorage.setItem("twiggy-still", still ? "yes" : "no");
  }, [still]);

  // Back and Forward always show a food page.
  useEffect(() => setTab("food"), [place]);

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
    setOtherDish(null);
    await chat.send(message);
    // Not with attempt(): that would hide an error from the chat.
    await refresh().catch((problem: Error) => setError(problem.message));
  }

  function openChat(id: string | null) {
    setWaitingMessage(null);
    attempt(() => chat.open(id));
  }

  function openTab(name: Tab) {
    if (name === "cart") return setCartOpen(true);
    if (name === "food" && tab === "food") location.hash = ""; // back to the start page
    setTab(name);
  }

  // ---------- Cart, orders and profile ----------

  // One change at a time, so tapping twice quickly doesn't add a dish twice.
  async function changeCart(dishId: string | null, action: () => Promise<void>) {
    if (isSaving.current) return;
    isSaving.current = true;
    setSavingDish(dishId);
    chat.forgetQuestion();
    await attempt(action);
    isSaving.current = false;
    setSavingDish(null);
  }

  // A cart holds food from one restaurant, so ask before a dish from another one empties it.
  function add(dish: Dish, avoid: string[]) {
    const isOtherRestaurant =
      cart !== null && cart.items.length > 0 && cart.restaurant_name !== dish.restaurant_name;
    if (isOtherRestaurant) setOtherDish({ dish, avoid });
    else saveDish(dish, avoid, false);
  }

  function saveDish(dish: Dish, avoid: string[], replaceCart: boolean) {
    setOtherDish(null);
    changeCart(dish.id, async () => {
      setCart(await addDish(dish.id, avoid, replaceCart));
      cheer();
      if (!noMotion) flyToCart(dish.id);
    });
  }

  function changeQuantity(dishId: string, quantity: number) {
    changeCart(dishId, async () => {
      setCart(await setQuantity(dishId, quantity));
    });
  }

  function cancel(id: string) {
    attempt(async () => {
      await cancelOrder(id);
      await loadOrders();
    });
  }

  function handleProfileSaved(changed: Profile) {
    setProfile(changed);
    chat.forgetQuestion();
    if (waitingMessage !== null && changed.address) {
      setWaitingMessage(null);
      sendMessage(waitingMessage);
    } else {
      attempt(refresh); // the cart's problems and warnings may be different now
    }
  }

  // ---------- The page ----------

  const dishCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const errorBox = profile && error && (
    <p className="error box" role="alert">
      {error}
      <button onClick={() => setError("")}>Hide</button>
    </p>
  );
  const cartAndOrders = (
    <>
      <CartPanel
        busy={chat.busy}
        onSetQuantity={changeQuantity}
        onOrder={() => ask("I'd like to order what's in my cart")}
      />
      <OrderList orders={orders} onCancel={cancel} />
    </>
  );
  const tools: CartTools = {
    busy: chat.busy,
    savingDish,
    onAdd: add,
    onSetQuantity: changeQuantity,
  };
  const hasFailed = !profile && error !== ""; // the first load

  return (
    <div className="home">
      <header className="top">
        <p className="brand">
          <img src="/art/icon.png" alt="" width={56} height={56} />
          <span>Twiggy Genie</span>
        </p>
        {profile && <LocationBar profile={profile} onSaved={handleProfileSaved} />}
      </header>
      <Tabs open={tab} dishCount={dishCount} onOpen={openTab} />

      <main>
        {hasFailed && (
          <div className="page">
            <h2>The page didn’t load</h2>
            <p role="alert">{error}</p>
            <button className="retry" onClick={load}>
              Try again
            </button>
          </div>
        )}
        {/* Hidden, not removed, so you come back to the same place in the list. */}
        <div className="tab-page" hidden={tab !== "food" || place !== "" || hasFailed}>
          <FoodPage
            busy={chat.busy || !profile}
            happy={happy}
            still={noMotion}
            onAsk={ask}
          />
        </div>
        {!profile && !hasFailed && (tab !== "food" || place !== "") && (
          <div className="page">
            <Loading text="Getting your profile" />
            {tab === "food" && (restaurantId ? <MenuSkeleton /> : <RestaurantSkeletons count={6} />)}
          </div>
        )}
        {profile && (
          <>
            {search && (
              <div className="tab-page" hidden={tab !== "food" || restaurantId !== null}>
                <RestaurantsPage
                  key={search}
                  search={search}
                  onProfileSaved={handleProfileSaved}
                />
              </div>
            )}
            {restaurantId && (
              <div className="tab-page" hidden={tab !== "food"}>
                <MenuPage
                  key={restaurantId}
                  restaurantId={restaurantId}
                  search={search}
                  tools={tools}
                />
              </div>
            )}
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

      {tab === "food" && place === "" && profile && (
        <GenieButton eatsMeat={profile.diet === "nonveg"} onOpen={() => setTab("genie")} />
      )}

      {cartOpen && (
        <CartDrawer onClose={() => setCartOpen(false)}>
          {errorBox}
          {cartAndOrders}
        </CartDrawer>
      )}
      {!cartOpen && errorBox}
      {otherDish && (
        <div className="notice box" role="alertdialog" aria-labelledby="replace-cart">
          <p id="replace-cart">
            Your cart has dishes from {cart?.restaurant_name}. Replace them with{" "}
            {otherDish.dish.name} from {otherDish.dish.restaurant_name}?
          </p>
          <button
            className="primary"
            disabled={chat.busy}
            onClick={() => saveDish(otherDish.dish, otherDish.avoid, true)}
          >
            Replace cart
          </button>
          <button autoFocus onClick={() => setOtherDish(null)}>
            Keep my cart
          </button>
        </div>
      )}
    </div>
  );
}
