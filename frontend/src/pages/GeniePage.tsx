import { type ReactNode, useEffect, useRef } from "react";

import type { CartTools } from "../components/food/DishCard";
import { Composer } from "../components/genie/Composer";
import { Genie } from "../components/genie/Genie";
import { MessageBubble } from "../components/genie/MessageBubble";
import { ChatSkeleton, Loading } from "../components/shared/Skeleton";
import { type Chat, newMessage } from "../hooks/useChat";
import { useStore } from "../store/store";
import type { OrderSummary } from "../types/types";

const EXAMPLES = [
  "Something spicy under ₹300, in 30 minutes",
  "A masala dosa, please",
  "I'm allergic to peanuts. What can I eat?",
  "What's good for dinner under ₹500?",
];
// The buttons below Genie's question: what they show, and what they say to Genie.
const ANSWERS = {
  order: [
    ["Yes, place the order", "Yes"],
    ["No, not yet", "No, don't order it."],
  ],
  cart: [
    ["Make a separate order", "Make a separate order for it."],
    ["Replace cart", "Replace my cart."],
    ["Keep my cart", "Keep my cart as it is."],
  ],
};
const ASK_LOCATION =
  "Where should I deliver? Then I can find restaurants near you and tell you when the food arrives.";

type Props = {
  chat: Chat;
  tools: CartTools;
  waitingMessage: string | null; // the user's message, while Genie asks for the location
  locationForm: ReactNode;
  onSend: (message: string) => void;
  onOpen: (id: string | null) => void;
};

export function GeniePage({ chat, tools, waitingMessage, locationForm, onSend, onOpen }: Props) {
  const { messages, conversations, busy, question } = chat;
  const oldChats = useRef<HTMLDivElement>(null);
  const endOfChat = useRef<HTMLDivElement>(null);
  const profile = useStore((store) => store.profile);
  // Not one from another city: it can't be ordered again.
  const lastOrder = useStore((store) => store.orders).find(
    (order) => order.status === "DELIVERED" && order.city === profile?.city,
  );
  const isEmpty = messages.length === 0 && waitingMessage === null && !chat.isOpening;

  useEffect(() => {
    endOfChat.current?.scrollIntoView({ block: "end" });
  }, [messages, question, waitingMessage]);

  function open(id: string | null) {
    oldChats.current?.hidePopover();
    onOpen(id);
  }

  return (
    <section className="chat">
      <div className="chat-bar">
        <button popoverTarget="old-chats">Your chats</button>
        <button disabled={busy || isEmpty} onClick={() => open(null)}>
          New chat
        </button>
        <div id="old-chats" className="box" popover="auto" ref={oldChats}>
          <h2>Your chats</h2>
          {conversations.length === 0 && <p>Your chats will be listed here.</p>}
          <ul>
            {conversations.map((item) => (
              <li key={item.id}>
                <button
                  disabled={busy}
                  aria-current={item.id === chat.conversationId}
                  onClick={() => open(item.id)}
                >
                  {item.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="messages">
        {chat.isOpening && (
          <>
            <Loading text="Opening your chat" />
            <ChatSkeleton />
          </>
        )}
        {isEmpty && (
          <div className="welcome">
            <Genie />
            {lastOrder ? (
              <LastOrder order={lastOrder} busy={busy} onSend={onSend} />
            ) : (
              <h1>What shall I find for you?</h1>
            )}
            <ul>
              {EXAMPLES.map((example) => (
                <li key={example}>
                  <button disabled={busy} onClick={() => onSend(example)}>
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul>
          {messages.map((message, index) => (
            <MessageBubble key={index} message={message} tools={tools}>
              {question && !busy && index === messages.length - 1 && (
                <div className="buttons">
                  {ANSWERS[question].map(([label, reply], i) => (
                    <button
                      key={label}
                      className={i === 0 ? "primary" : ""}
                      onClick={() => onSend(reply)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </MessageBubble>
          ))}
          {waitingMessage !== null && (
            <>
              <MessageBubble message={newMessage("user", waitingMessage)} tools={tools} />
              <MessageBubble message={newMessage("assistant", ASK_LOCATION)} tools={tools}>
                {locationForm}
              </MessageBubble>
            </>
          )}
        </ul>
        <div ref={endOfChat} />
      </div>
      <Composer busy={busy || waitingMessage !== null} onSend={onSend} />
    </section>
  );
}

type LastOrderProps = { order: OrderSummary; busy: boolean; onSend: (message: string) => void };

// Genie remembers what you ate last, and asks about it.
function LastOrder({ order, busy, onSend }: LastOrderProps) {
  const name = useStore((store) => store.profile?.name?.split(" ")[0]);
  const dish = order.items[0].name.split(" (")[0]; // "Masala Dosa (Large)" -> "Masala Dosa"
  return (
    <>
      <h1>
        {name ? `Hi ${name}, how` : "How"} was your {dish}?
      </h1>
      <p>You had it from {order.restaurant_name}. Shall I get you the same again?</p>
      <div className="buttons">
        <button
          className="primary"
          disabled={busy}
          onClick={() => onSend(`Order the same again as last time from ${order.restaurant_name}.`)}
        >
          Order the same again
        </button>
        <button
          disabled={busy}
          onClick={() => onSend("Suggest something different from my last order.")}
        >
          Something different
        </button>
      </div>
    </>
  );
}
