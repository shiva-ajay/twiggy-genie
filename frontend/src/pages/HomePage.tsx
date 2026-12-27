import { useEffect, useRef, useState } from "react";

import { addDish, cancelOrder, forgetAllergen, setQuantity } from "../api/api";
import { CartDrawer } from "../components/cart/CartDrawer";
import { CartPanel } from "../components/cart/CartPanel";
import { OrderList } from "../components/orders/OrderList";
import type { CartTools } from "../components/food/DishCard";
import { GenieButton } from "../components/genie/GenieButton";
import { LocationBar } from "../components/profile/LocationBar";
import { LocationForm } from "../components/profile/LocationForm";
import { EMPTY_PROFILE } from "../components/profile/ProfileFields";
import { LoginPrompt } from "../components/shared/LoginPrompt";
import { Loading, MenuSkeleton, RestaurantSkeletons } from "../components/shared/Skeleton";
import { type Tab, Tabs } from "../components/shared/Tabs";
import { useChat } from "../hooks/useChat";
import { readPlace, usePlace } from "../hooks/usePlace";
import { useStore } from "../store/store";
import { DEFAULT_CITY } from "../utils/location";
import type { Dish, OrderSummary, Profile } from "../types/types";
import { flyToCart } from "../utils/flyToCart";
import { ConnectPage } from "./ConnectPage";
import { FoodPage } from "./FoodPage";
import { GeniePage } from "./GeniePage";
import { MenuPage } from "./MenuPage";
import { OrdersPage } from "./OrdersPage";
import { ProfilePage } from "./ProfilePage";
import { RestaurantsPage } from "./RestaurantsPage";

// Food to put in the cart: a dish, or all dishes of an old order.
type NewFood = {
  name: string;
  restaurant: string;
  dishId: string | null;
  save: (replaceCart: boolean) => Promise<void>;
};

const FINISHED = ["DELIVERED", "CANCELLED"];
const ORDER_REFRESH_MS = 5000;
const HAPPY_MS = 1500;
// Someone who isn't logged in. The backend uses the same city, and shows them all food.
const GUEST: Profile = { ...EMPTY_PROFILE, city: DEFAULT_CITY, diet: "nonveg" };

type Props = {
  isGuest: boolean;
  firstTab: Tab;
  // Opens the login page. Afterwards the user sees backTo, or else the food.
  onNeedLogin: (reason: string, backTo?: Tab) => void;
  onLogOut: () => void;
};

export function HomePage({ isGuest, firstTab, onNeedLogin, onLogOut }: Props) {
  const [tab, setTab] = useState(firstTab);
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
  // Food from another restaurant, while we ask whether to replace the cart.
  const [otherFood, setOtherFood] = useState<NewFood | null>(null);
  const [openOrder, setOpenOrder] = useState<string | null>(null); // on the Orders page
  const isSaving = useRef(false); // the cart is being changed
  const [savingDish, setSavingDish] = useState<string | null>(null);
  const chat = useChat({
    onCart: setCart,
    onProfileChanged: reloadProfile,
    onOrderPlaced: cheer,
    onError: setError,
  });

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

  // Genie saved an allergy, so show it in the profile, and any problem it causes in the cart.
  function reloadProfile() {
    attempt(async () => {
      await Promise.all([loadProfile(), loadCart()]);
    });
  }

  function load() {
    if (isGuest) return setProfile(GUEST); // nothing else to load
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
  useEffect(() => {
    const showFood = () => setTab("food");
    addEventListener("hashchange", showFood);
    return () => removeEventListener("hashchange", showFood);
  }, []);

  const noMotion = still || matchMedia("(prefers-reduced-motion: reduce)").matches;

  function cheer() {
    setHappy(true);
    setTimeout(() => setHappy(false), HAPPY_MS);
  }

  // ---------- Talking to Genie ----------

  // Genie needs to know where to deliver before it can search, so it asks that first.
  function ask(message: string) {
    if (isGuest) return onNeedLogin("Log in to order with Genie.");
    setCartOpen(false);
    setTab("genie");
    if (profile?.address) sendMessage(message);
    else setWaitingMessage(message);
  }

  async function sendMessage(message: string) {
    setError("");
    setOtherFood(null);
    await chat.send(message);
    // Not with attempt(): that would hide an error from the chat.
    await refresh().catch((problem: Error) => setError(problem.message));
  }

  function openChat(id: string | null) {
    setWaitingMessage(null);
    attempt(() => chat.open(id));
  }

  const logIn = () => onNeedLogin("Welcome back.");

  function openTab(name: Tab) {
    if (isGuest && name === "profile") return logIn();
    if (isGuest && name === "genie") return onNeedLogin("Log in to order with Genie.");
    if (name === "cart") return setCartOpen(true);
    if (name === "orders") setOpenOrder(null); // the whole list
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

  // A cart holds food from one restaurant, so ask before food from another one empties it.
  function add(food: NewFood) {
    const isOtherRestaurant =
      cart !== null && cart.items.length > 0 && cart.restaurant_name !== food.restaurant;
    if (isOtherRestaurant) setOtherFood(food);
    else saveFood(food, false);
  }

  function saveFood(food: NewFood, replaceCart: boolean) {
    setOtherFood(null);
    changeCart(food.dishId, () => food.save(replaceCart));
  }

  function addOneDish(dish: Dish, avoid: string[]) {
    if (isGuest) return onNeedLogin(`Log in to add ${dish.name} to your cart.`);
    async function save(replaceCart: boolean) {
      setCart(await addDish(dish.id, avoid, replaceCart));
      cheer();
      if (!noMotion) flyToCart(dish.id);
    }
    add({ name: dish.name, restaurant: dish.restaurant_name, dishId: dish.id, save });
  }

  // Puts the same dishes in the cart. The backend checks each one again, at today's price.
  function orderAgain(order: OrderSummary) {
    async function save(replaceCart: boolean) {
      for (const [index, item] of order.items.entries()) {
        const isFirst = index === 0; // only the first dish may empty the old cart
        setCart(await addDish(item.dish_id, [], replaceCart && isFirst, item.quantity));
      }
      setCartOpen(true);
    }
    add({ name: "your old order", restaurant: order.restaurant_name, dishId: null, save });
  }

  function showOrder(id: string | null) {
    setCartOpen(false);
    setOpenOrder(id);
    setTab("orders");
  }

  function changeQuantity(dishId: string, quantity: number) {
    changeCart(dishId, async () => {
      setCart(await setQuantity(dishId, quantity));
    });
  }

  function stopAvoiding(allergen: string) {
    changeCart(null, async () => setCart(await forgetAllergen(allergen)));
  }

  function cancel(id: string) {
    attempt(async () => {
      await cancelOrder(id);
      await loadOrders();
    });
  }

  function handleProfileSaved(changed: Profile) {
    setProfile(changed);
    setOtherFood(null);
    chat.forgetQuestion();
    attempt(refresh); // the cart may be empty now, or have other problems and warnings
    if (waitingMessage !== null && changed.address) {
      setWaitingMessage(null);
      sendMessage(waitingMessage);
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
  const cartAndOrders = isGuest ? (
    <LoginPrompt title="Your cart" text="Log in to add dishes and order them." onLogIn={logIn} />
  ) : (
    <>
      <CartPanel
        busy={chat.busy}
        onSetQuantity={changeQuantity}
        onForgetAllergen={stopAvoiding}
        onOrder={() => ask("I'd like to order what's in my cart")}
      />
      <OrderList orders={orders} onCancel={cancel} onOpen={showOrder} />
    </>
  );
  const tools: CartTools = {
    busy: chat.busy,
    savingDish,
    onAdd: addOneDish,
    onSetQuantity: changeQuantity,
    onOpenMenu: () => setTab("food"),
  };
  const hasFailed = !profile && error !== ""; // the first load

  return (
    <div className="home">
      <header className="top">
        <p className="brand">
          <img src="/art/icon.png" alt="" width={56} height={56} />
          <span>Twiggy Genie</span>
        </p>
        {!isGuest && profile && <LocationBar profile={profile} onSaved={handleProfileSaved} />}
      </header>
      <Tabs open={tab} isGuest={isGuest} dishCount={dishCount} onOpen={openTab} />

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
            isGuest={isGuest}
            onAsk={ask}
            onConnect={() => setTab("connect")}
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
            {isGuest && tab === "orders" && (
              <LoginPrompt
                title="Your orders"
                text="Log in to see your orders and track them."
                onLogIn={logIn}
              />
            )}
            {!isGuest && tab === "genie" && (
              <GeniePage
                chat={chat}
                tools={tools}
                waitingMessage={waitingMessage}
                locationForm={<LocationForm profile={profile} onSaved={handleProfileSaved} />}
                onSend={ask}
                onOpen={openChat}
              />
            )}
            {!isGuest && tab === "orders" && (
              <div className="tab-page">
                <OrdersPage
                  busy={chat.busy}
                  openId={openOrder}
                  onOpen={setOpenOrder}
                  onCancel={cancel}
                  onOrderAgain={orderAgain}
                />
              </div>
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
            {tab === "connect" && (
              <div className="tab-page">
                <ConnectPage
                  isGuest={isGuest}
                  onLogIn={() => onNeedLogin("Log in to create your token.", "connect")}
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
        <GenieButton eatsMeat={profile.diet === "nonveg"} onOpen={() => openTab("genie")} />
      )}

      {cartOpen && (
        <CartDrawer onClose={() => setCartOpen(false)}>
          {errorBox}
          {cartAndOrders}
        </CartDrawer>
      )}
      {!cartOpen && errorBox}
      {otherFood && (
        <div className="notice box" role="alertdialog" aria-labelledby="replace-cart">
          <p id="replace-cart">
            Your cart has dishes from {cart?.restaurant_name}. Replace them with{" "}
            {otherFood.name} from {otherFood.restaurant}?
          </p>
          <button
            className="primary"
            disabled={chat.busy}
            onClick={() => saveFood(otherFood, true)}
          >
            Replace cart
          </button>
          <button autoFocus onClick={() => setOtherFood(null)}>
            Keep my cart
          </button>
        </div>
      )}
    </div>
  );
}
