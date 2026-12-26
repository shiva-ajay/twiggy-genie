import { useEffect, useState } from "react";
import { create } from "zustand";

import { getCart, getChoices, getMenu, getOrders, getProfile, searchRestaurants } from "./api";
import type { Cart, Choices, Menu, OrderSummary, Profile, RestaurantResult } from "./types";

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
const EMPTY = { profile: null, cart: null, orders: [], ...NO_FOOD };

export const getListKey = (filters: Filters) => JSON.stringify(filters);

const isFresh = (saved?: { savedAt: number } | null) =>
  saved != null && Date.now() - saved.savedAt < FRESH_MS;

export const useStore = create<Store>((set, get) => {
  // Gets the next restaurants and saves them after the ones we already have.
  async function loadPage(filters: Filters, shown: RestaurantResult[]) {
    const { profile } = get();
    const page = { limit: String(PAGE_SIZE), offset: String(shown.length) };
    const found = await searchRestaurants({ ...filters, ...page });
    if (get().profile !== profile) return; // see setProfile
    const list = {
      restaurants: [...shown, ...found.restaurants],
      total: found.total_restaurants,
      message: found.message,
      savedAt: Date.now(),
    };
    set({ lists: { ...get().lists, [getListKey(filters)]: list } });
  }

  return {
    ...EMPTY,

    // Food we saved for the old diet, allergies or city may be wrong now, so forget it.
    // For the same reason, the functions below ignore an answer to the old profile.
    setProfile: (profile) => set({ profile, ...NO_FOOD }),
    setCart: (cart) => set({ cart }),

    // These three always ask the backend.
    loadProfile: async () => get().setProfile(await getProfile()),
    loadCart: async () => set({ cart: await getCart() }),
    loadOrders: async () => set({ orders: await getOrders() }),

    // These ask only if we have no fresh answer.
    loadHome: async () => {
      const { profile, home } = get();
      if (profile === null || isFresh(home)) return;
      const [choices, found] = await Promise.all([
        getChoices(),
        searchRestaurants({ limit: String(SUGGESTIONS) }),
      ]);
      if (get().profile !== profile) return;
      set({ home: { choices, suggested: found.restaurants, savedAt: Date.now() } });
    },

    loadMenu: async (restaurantId) => {
      const { profile, menus } = get();
      if (isFresh(menus[restaurantId])) return;
      const menu = await getMenu(restaurantId);
      if (get().profile !== profile) return;
      set({ menus: { ...get().menus, [restaurantId]: { menu, savedAt: Date.now() } } });
    },

    openList: async (filters) => {
      if (!isFresh(get().lists[getListKey(filters)])) await loadPage(filters, []);
    },

    loadMore: (filters) => loadPage(filters, get().lists[getListKey(filters)].restaurants),

    clear: () => set(EMPTY),
  };
});

// Runs a load function when a page opens, and again when one of the needs changes.
export function useLoad(load: () => Promise<void>, needs: unknown[]) {
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let isOld = false; // the page is gone or needs something else, so ignore the error
    setError("");
    load().catch((problem: Error) => !isOld && setError(problem.message));
    return () => {
      isOld = true;
    };
  }, [...needs, tries]);
  return { error, retry: () => setTries(tries + 1) };
}
