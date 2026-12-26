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

export type ToolCall = { tool: string; ok?: boolean; error?: string };

export type Message = {
  role: "user" | "assistant";
  content: string;
  tool_trace: ToolCall[] | null;
};

export type ConversationSummary = { id: string; title: string | null };

export type Conversation = ConversationSummary & { messages: Message[] };
