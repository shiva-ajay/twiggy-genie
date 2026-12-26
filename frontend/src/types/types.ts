// The same shapes as the backend's schemas in backend/app/schemas.

export type Profile = {
  name: string | null;
  phone: string | null; // 10 digits, without +91
  gender: string | null; // null = prefers not to say
  avatar: string | null; // a name from data/avatars.ts
  city: string;
  diet: string;
  allergens: string[];
  address: string | null;
  lat: number | null;
  lng: number | null;
  default_budget: number | null;
};

export type Account = { token: string; email: string; profile: Profile };

export type CartItem = {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

export type Cart = {
  restaurant_name: string | null;
  items: CartItem[];
  total: number;
  eta_minutes: number | null;
  extra_allergens: string[];
  problems: string[];
  warnings: string[];
};

export type OrderSummary = {
  id: string;
  status: string;
  restaurant_name: string;
  city: string;
  items: CartItem[];
  total: number;
  address: string | null;
  placed_at: string;
  minutes_left: number; // 0 once delivered or cancelled
  seconds_left: number;
  clock_speed: number; // simulated seconds for each real one
};

// A dish on a card, from a search.
export type Dish = {
  id: string;
  name: string;
  restaurant_name: string;
  price: number;
  veg_type: string;
  spice_level: number;
  eta_minutes: number;
  // Only on a menu:
  rating?: number;
  allergens?: string[];
  jain_friendly?: boolean;
};

export type Restaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  distance_km: number;
  open_hours: string;
  within_open_hours: boolean;
};

export type RestaurantResult = {
  restaurant: Restaurant;
  matching_dishes: number;
  lowest_price: number;
  fastest_eta_minutes: number;
  top_dishes: Omit<Dish, "restaurant_name">[]; // up to 3
};

export type MenuDish = Omit<Dish, "restaurant_name"> & {
  rating: number;
  allergens: string[];
  jain_friendly: boolean;
  can_add: boolean;
  blocked_reasons: string[]; // such as "Contains peanut"
};

// What this user can eat in their city.
export type Choices = { dishes: string[]; cuisines: string[] };

export type Menu = {
  restaurant: Restaurant;
  message: string | null; // says why, when it can't deliver to this user
  dishes: MenuDish[];
};

export type SearchResult = {
  restaurants: RestaurantResult[]; // only this page of them
  total_restaurants: number;
  message: string | null; // says why, when nothing matched
  corrected_query: string | null; // what was searched for, if the spelling was corrected
};

export type ToolCall = {
  tool: string;
  ok?: boolean;
  error?: string;
  dishes?: Dish[]; // what a search found
  restaurants?: RestaurantResult[]; // instead of dishes, when the user asked for restaurants
  exclude_allergens?: string[]; // allergies from the chat, used in that search
};

export type Message = {
  role: "user" | "assistant";
  content: string;
  tool_trace: ToolCall[] | null;
};

export type ConversationSummary = { id: string; title: string | null };

export type Conversation = ConversationSummary & { messages: Message[] };
