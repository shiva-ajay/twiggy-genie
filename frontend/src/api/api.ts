// Every request to the backend goes through this file.

import type {
  Account,
  Cart,
  Choices,
  Conversation,
  ConversationSummary,
  Menu,
  OrderSummary,
  Profile,
  SearchResult,
  ToolCall,
} from "../types/types";
import { DEFAULT_CITY } from "../utils/location";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";
// Always the live server, also when the website runs on your own computer.
export const MCP_URL = "https://twiggy-genie-api-jg19.onrender.com/mcp";
const TOKEN_KEY = "twiggy-token";

// ---------- The login token ----------

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const saveToken = (token: string) => localStorage.setItem(TOKEN_KEY, token);
export const removeToken = () => localStorage.removeItem(TOKEN_KEY);

// App.tsx sets this. It runs when the backend refuses our token.
let onLoggedOut = () => {};
export const whenLoggedOut = (action: () => void) => {
  onLoggedOut = action;
};

// ---------- Sending requests ----------

const WAITS_MS = [1000, 2000]; // before the second and the third try
const TROUBLE = [502, 503, 504]; // the server or its database can't answer right now

// Loading something changes nothing, so if it fails for a moment, we quietly try again.
// Anything else is sent once: a second try could add a dish or place an order twice.
async function fetchPatiently(url: string, options: RequestInit): Promise<Response> {
  if (options.method === "GET") {
    for (const wait of WAITS_MS) {
      const response = await fetch(url, options).catch(() => null);
      if (response && !TROUBLE.includes(response.status)) return response;
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  return fetch(url, options);
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const token = getToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetchPatiently(API_URL + path, { method, headers, body: JSON.stringify(body) });
  } catch {
    throw new Error("We can't connect right now. Check your internet and try again.");
  }
  if (response.ok) return response;

  if (response.status === 401 && token) onLoggedOut();
  throw new Error(await readError(response));
}

// The backend's errors look like {"error": {"code", "message", "fields"}}.
async function readError(response: Response): Promise<string> {
  const reply = await response.json().catch(() => null);
  const error = reply?.error;
  if (!error) return "Something went wrong. Try again.";
  if (!error.fields) return error.message;
  const problems = error.fields.map(
    (item: { field: string; message: string }) => `${item.field}: ${item.message}`,
  );
  return problems.join(". ");
}

async function getJson<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await send(method, path, body)).json();
}

// ---------- The endpoints ----------

export const logIn = (email: string, password: string) =>
  getJson<Account>("POST", "/api/auth/login", { email, password });

export const signUp = (email: string, password: string, profile: Profile) =>
  getJson<Account>("POST", "/api/auth/signup", { email, password, profile });

// A token for the user's own AI app, such as Claude or Cursor.
export const createMcpToken = () =>
  getJson<{ token: string; expires_at: string }>("POST", "/api/auth/mcp-token");

// Only for testing on your own computer. main.tsx uses it to skip the login page.
export const createTestUser = () =>
  getJson<{ token: string }>("POST", "/api/eval/token", {
    city: DEFAULT_CITY,
    diet: "nonveg",
    allergens: [],
    budget: 1000,
  });

export const getProfile = () => getJson<Profile>("GET", "/api/profile");

// Saves only what the user changed in a form. before = the profile when the form opened.
// The backend replaces the whole profile, and an open form can be old: Genie or another device
// may have saved an allergy since. So we get the newest profile first, and change only that.
export async function saveProfileChanges(before: Profile, after: Profile): Promise<Profile> {
  const newest = await getProfile();
  const changes: Partial<Profile> = {};
  for (const key of Object.keys(after) as (keyof Profile)[]) {
    if (after[key] !== before[key]) Object.assign(changes, { [key]: after[key] });
  }

  // The address, city and map location belong together.
  const { address, city, lat, lng } = after;
  const hasMoved = ["address", "city", "lat", "lng"].some((key) => key in changes);
  if (hasMoved) Object.assign(changes, { address, city, lat, lng });

  // Remove only the allergies that the user removed here, and keep new ones from elsewhere.
  const removed = before.allergens.filter((name) => !after.allergens.includes(name));
  const kept = newest.allergens.filter((name) => !removed.includes(name));
  const added = after.allergens.filter((name) => !before.allergens.includes(name));
  changes.allergens = [...kept, ...added];

  return getJson<Profile>("PUT", "/api/profile", { ...newest, ...changes });
}

export const searchRestaurants = (filters: Record<string, string>) =>
  getJson<SearchResult>("GET", `/api/restaurants?${new URLSearchParams(filters)}`);

export const getChoices = () => getJson<Choices>("GET", "/api/restaurants/choices");

export const getMenu = (restaurantId: string) =>
  getJson<Menu>("GET", `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`);

export const getCart = () => getJson<Cart>("GET", "/api/cart");

// replaceCart empties the cart first, if it is from another restaurant. Ask the user before that.
export const addDish = (
  dishId: string,
  excludeAllergens: string[],
  replaceCart: boolean,
  quantity = 1,
) =>
  getJson<Cart>("POST", "/api/cart/items", {
    dish_id: dishId,
    quantity,
    exclude_allergens: excludeAllergens,
    replace_cart: replaceCart,
  });

// A quantity of 0 removes the dish.
export const setQuantity = (dishId: string, quantity: number) =>
  getJson<Cart>("POST", "/api/cart/items", { dish_id: dishId, quantity, mode: "set" });

// Stops avoiding an allergen from the chat. The profile's allergies stay.
export const forgetAllergen = (allergen: string) =>
  getJson<Cart>("DELETE", `/api/cart/allergens/${allergen}`);

export const getOrders = () => getJson<OrderSummary[]>("GET", "/api/orders");
export const cancelOrder = (id: string) => getJson("POST", `/api/orders/${id}/cancel`);

export const getConversations = () =>
  getJson<ConversationSummary[]>("GET", "/api/conversations");
export const getConversation = (id: string) =>
  getJson<Conversation>("GET", `/api/conversations/${id}`);

// ---------- Talking to Genie ----------

export type ChatEvent =
  | { name: "conversation"; data: { id: string } }
  | { name: "token"; data: { text: string } }
  | { name: "tool_start"; data: { tool: string } }
  | { name: "tool_end"; data: ToolCall }
  | { name: "cart_updated"; data: Cart }
  | { name: "profile_updated"; data: { saved_allergies: string[] } }
  | { name: "confirmation_required"; data: { question: string } }
  | { name: "cart_question"; data: { question: string } }
  | { name: "order_placed"; data: { id: string } }
  | { name: "done"; data: { reply: string } }
  | { name: "error"; data: { code: string; message: string } };

// The reply arrives as a stream of events. onEvent runs for each one.
export async function chat(
  message: string,
  conversationId: string | null,
  onEvent: (event: ChatEvent) => void,
): Promise<void> {
  const body = { message, conversation_id: conversationId };
  const response = await send("POST", "/api/chat", body);
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();

  let waiting = ""; // text that isn't a complete event yet
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    waiting += value;
    const blocks = waiting.split("\n\n"); // an empty line ends each event
    waiting = blocks.pop()!;
    blocks.forEach((block) => onEvent(readEvent(block)));
  }
}

// One event looks like this:  event: token
//                             data: {"text": "Hello"}
function readEvent(block: string): ChatEvent {
  const [nameLine, dataLine] = block.split("\n");
  return {
    name: nameLine.replace("event: ", ""),
    data: JSON.parse(dataLine.replace("data: ", "")),
  } as ChatEvent;
}
