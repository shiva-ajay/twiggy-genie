// The same shapes as the backend's schemas in backend/app/schemas.

export type Profile = {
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
  total: number;
  minutes_left: number;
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
};

export type SearchResult = {
  restaurants: {
    restaurant: { id: string; name: string; rating: number };
    top_dishes: Omit<Dish, "restaurant_name">[];
  }[];
  total_restaurants: number;
  message: string | null; // says why, when nothing matched
};

export type ToolCall = {
  tool: string;
  ok?: boolean;
  error?: string;
  dishes?: Dish[]; // what a search found
  exclude_allergens?: string[]; // allergies from the chat, used in that search
};

export type Message = {
  role: "user" | "assistant";
  content: string;
  tool_trace: ToolCall[] | null;
};

export type ConversationSummary = { id: string; title: string | null };

export type Conversation = ConversationSummary & { messages: Message[] };
