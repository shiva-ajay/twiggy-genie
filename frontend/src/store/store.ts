import { create } from "zustand";

import { getCart, getChoices, getMenu, getOrders, getProfile, searchRestaurants } from "../api/api";
import type { Cart, Choices, Menu, OrderSummary, Profile, RestaurantResult } from "../types/types";

// What the backend told us, kept in one place. Every page reads it from here, so opening
// the same menu or list again shows it at once, without another request.
//
// It is only in memory: reloading the page or logging out empties it. The address and
// allergies are private, so they are never saved in the browser.

const FRESH_MS = 5 * 60 * 1000; // ask again after 5 minutes: restaurants close, times change
const PAGE_SIZE = 6; // restaurants in one request
const SUGGESTIONS = 6;

type Filters = Record<string, string>;
type Home = { choices: Choices; suggested: RestaurantResult[]; savedAt: number };
type SavedMenu = { menu: Menu; savedAt: number };
type SavedList = {
  restaurants: RestaurantResult[]; // the ones we have so far
  total: number;
  message: string | null;
  corrected: string | null; // the search words, if their spelling was corrected
  savedAt: number;
};

type Store = {
  // null = not loaded yet
  profile: Profile | null;
  cart: Cart | null;
  orders: OrderSummary[];
  home: Home | null;
  menus: Record<string, SavedMenu>; // by restaurant id
  lists: Record<string, SavedList>; // by getListKey(filters)
  foodVersion: number; // goes up when we forget the food, so open pages ask again

  setProfile: (profile: Profile) => void;
  setCart: (cart: Cart) => void;
  loadProfile: () => Promise<void>;
  loadCart: () => Promise<void>;
  loadOrders: () => Promise<void>;
  loadHome: () => Promise<void>;
  loadMenu: (restaurantId: string) => Promise<void>;
  openList: (filters: Filters) => Promise<void>;
  loadMore: (filters: Filters) => Promise<void>;
  clear: () => void;
};

const NO_FOOD = { home: null, menus: {}, lists: {} };
const EMPTY = { profile: null, cart: null, orders: [] };

export const getListKey = (filters: Filters) => JSON.stringify(filters);

const isFresh = (saved?: { savedAt: number } | null) =>
  saved != null && Date.now() - saved.savedAt < FRESH_MS;

export const useStore = create<Store>((set, get) => {
  // Food we saved for the old diet, allergies or city may be wrong now, so forget it.
  // For the same reason, the functions below ignore an answer from before that.
  const forgetFood = () => set({ ...NO_FOOD, foodVersion: get().foodVersion + 1 });

  // Gets the next restaurants and saves them after the ones we already have.
  async function loadPage(filters: Filters, shown: RestaurantResult[]) {
    const { foodVersion } = get();
    const page = { limit: String(PAGE_SIZE), offset: String(shown.length) };
    const found = await searchRestaurants({ ...filters, ...page });
    if (get().foodVersion !== foodVersion) return; // see forgetFood
    const list = {
      restaurants: [...shown, ...found.restaurants],
      total: found.total_restaurants,
      message: found.message,
      corrected: found.corrected_query,
      savedAt: Date.now(),
    };
    set({ lists: { ...get().lists, [getListKey(filters)]: list } });
  }

  return {
    ...EMPTY,
    ...NO_FOOD,
    foodVersion: 0,

    setProfile: (profile) => {
      set({ profile });
      forgetFood();
    },

    // An allergy mentioned in the chat is saved on the cart, so it changes the food too.
    setCart: (cart) => {
      const before = get().cart;
      const changed = before && String(before.extra_allergens) !== String(cart.extra_allergens);
      set({ cart });
      if (changed) forgetFood();
    },

    // These three always ask the backend.
    loadProfile: async () => get().setProfile(await getProfile()),
    loadCart: async () => get().setCart(await getCart()),
    loadOrders: async () => set({ orders: await getOrders() }),

    // These ask only if we have no fresh answer.
    loadHome: async () => {
      const { profile, home, foodVersion } = get();
      if (profile === null || isFresh(home)) return;
      const [choices, found] = await Promise.all([
        getChoices(),
        searchRestaurants({ limit: String(SUGGESTIONS) }),
      ]);
      if (get().foodVersion !== foodVersion) return;
      set({ home: { choices, suggested: found.restaurants, savedAt: Date.now() } });
    },

    loadMenu: async (restaurantId) => {
      const { menus, foodVersion } = get();
      if (isFresh(menus[restaurantId])) return;
      const menu = await getMenu(restaurantId);
      if (get().foodVersion !== foodVersion) return;
      set({ menus: { ...get().menus, [restaurantId]: { menu, savedAt: Date.now() } } });
    },

    openList: async (filters) => {
      if (!isFresh(get().lists[getListKey(filters)])) await loadPage(filters, []);
    },

    loadMore: (filters) => loadPage(filters, get().lists[getListKey(filters)].restaurants),

    clear: () => {
      set(EMPTY);
      forgetFood();
    },
  };
});
