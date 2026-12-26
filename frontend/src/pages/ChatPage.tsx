import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import {
  cancelOrder,
  chat,
  type ChatEvent,
  getCart,
  getConversation,
  getConversations,
  getOrders,
  setQuantity,
} from "../api";
import { CartPanel } from "../components/CartPanel";
import { MessageBubble } from "../components/MessageBubble";
import { OrderList } from "../components/OrderList";
import type { Cart, ConversationSummary, Message, OrderSummary } from "../types";

const EXAMPLES = [
  "Something spicy under ₹300, in 30 minutes",
  "A masala dosa, please",
  "I'm allergic to peanuts. What can I eat?",
];
const FINISHED = ["DELIVERED", "CANCELLED"];
const ORDER_REFRESH_MS = 5000;

export function ChatPage({ visible }: { visible: boolean }) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false); // Genie is answering
  const [mustConfirm, setMustConfirm] = useState(false); // Genie waits for a yes
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [error, setError] = useState("");
  const endOfChat = useRef<HTMLDivElement>(null);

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
    const [newCart, newOrders, newConversations] = await Promise.all([
      getCart(),
      getOrders(),
      getConversations(),
    ]);
    setCart(newCart);
    setOrders(newOrders);
    setConversations(newConversations);
  }

  // Also after coming back from the profile, which can change the cart's warnings.
  useEffect(() => {
    if (visible) attempt(refresh);
  }, [visible]);

  // Follow the order's status until it is delivered.
  const isDelivering = orders.some((order) => !FINISHED.includes(order.status));
  useEffect(() => {
    if (!isDelivering) return;
    const timer = setInterval(() => {
      getOrders().then(setOrders, () => {}); // if it fails, the next one may work
    }, ORDER_REFRESH_MS);
    return () => clearInterval(timer);
  }, [isDelivering]);

  useEffect(() => {
    endOfChat.current?.scrollIntoView({ block: "end" });
  }, [messages, mustConfirm]);

  // ---------- Talking to Genie ----------

  // Changes the last message, which is the reply that Genie is writing.
  function changeReply(change: (reply: Message) => Message) {
    setMessages((all) => [...all.slice(0, -1), change(all[all.length - 1])]);
  }

  function handleEvent({ name, data }: ChatEvent) {
    switch (name) {
      case "conversation":
        return setConversationId(data.id);
      case "token":
        return changeReply((reply) => ({ ...reply, content: reply.content + data.text }));
      case "tool_start":
        return changeReply((reply) => ({
          ...reply,
          tool_trace: [...(reply.tool_trace ?? []), { tool: data.tool }],
        }));
      case "tool_end":
        return changeReply((reply) => ({
          ...reply,
          tool_trace: [...(reply.tool_trace ?? []).slice(0, -1), data],
        }));
      case "cart_updated":
        return setCart(data);
      case "confirmation_required":
        return setMustConfirm(true);
      case "done": // the complete reply replaces the pieces
        return changeReply((reply) => ({ ...reply, content: data.reply }));
      case "error":
        return setError(data.message);
    }
  }

  async function sendMessage(message: string) {
    if (busy || message.trim() === "") return;
    setBusy(true);
    setText("");
    setMustConfirm(false);
    setMessages((all) => [
      ...all,
      { role: "user", content: message, tool_trace: null },
      { role: "assistant", content: "", tool_trace: null },
    ]);
    await attempt(async () => {
      await chat(message, conversationId, handleEvent);
      await refresh();
    });
    // If Genie couldn't answer, don't leave an empty reply behind.
    setMessages((all) => all.filter((item) => item.content || item.tool_trace));
    setBusy(false);
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    // While typing Hindi or Telugu, Enter may only choose a word.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    sendMessage(text);
  }

  function openConversation(id: string) {
    setMustConfirm(false);
    setConversationId(id || null);
    if (!id) return setMessages([]); // a new chat
    attempt(async () => setMessages((await getConversation(id)).messages));
  }

  // ---------- The page ----------

  return (
    <main className="chat-page" hidden={!visible}>
      <section className="chat">
        <div className="chat-bar">
          <label className="visually-hidden" htmlFor="conversation">
            Choose a chat
          </label>
          <select
            id="conversation"
            disabled={busy}
            value={conversationId ?? ""}
            onChange={(event) => openConversation(event.target.value)}
          >
            <option value="">New chat</option>
            {conversations.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>
          <button disabled={busy} onClick={() => openConversation("")}>
            Start a new chat
          </button>
        </div>

        <div className="messages">
          {messages.length === 0 && (
            <div className="welcome">
              <h1>What do you feel like eating?</h1>
              {EXAMPLES.map((example) => (
                <button key={example} onClick={() => sendMessage(example)}>
                  {example}
                </button>
              ))}
            </div>
          )}
          <ul>
            {messages.map((message, index) => (
              <MessageBubble key={index} message={message} />
            ))}
          </ul>
          <p className="status" role="status">
            {busy && "Genie is working…"}
          </p>
          {mustConfirm && !busy && (
            <div className="confirm">
              <button className="primary" onClick={() => sendMessage("Yes")}>
                Yes, place the order
              </button>
              <button onClick={() => sendMessage("No, don't order it.")}>No, not yet</button>
            </div>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div ref={endOfChat} />
        </div>

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            sendMessage(text);
          }}
        >
          <label className="visually-hidden" htmlFor="message">
            Message to Genie
          </label>
          <textarea
            id="message"
            rows={1}
            maxLength={2000}
            placeholder="Ask for a dish, a price or a time"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKey}
          />
          <button className="primary" disabled={busy || text.trim() === ""}>
            Send
          </button>
        </form>
      </section>

      <aside>
        <CartPanel
          cart={cart}
          busy={busy}
          onSetQuantity={(dishId, quantity) =>
            attempt(async () => {
              setMustConfirm(false); // the order that Genie showed is out of date
              setCart(await setQuantity(dishId, quantity));
            })
          }
        />
        <OrderList
          orders={orders}
          onCancel={(id) =>
            attempt(async () => {
              await cancelOrder(id);
              setOrders(await getOrders());
            })
          }
        />
      </aside>
    </main>
  );
}
