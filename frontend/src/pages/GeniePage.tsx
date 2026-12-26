import { type ReactNode, useEffect, useRef } from "react";

import type { CartTools } from "../components/food/DishCard";
import { Composer } from "../components/genie/Composer";
import { Genie } from "../components/genie/Genie";
import { MessageBubble } from "../components/genie/MessageBubble";
import { ChatSkeleton, Loading } from "../components/shared/Skeleton";
import { type Chat, newMessage } from "../hooks/useChat";

const EXAMPLES = [
  "Something spicy under ₹300, in 30 minutes",
  "A masala dosa, please",
  "I'm allergic to peanuts. What can I eat?",
  "What's good for dinner under ₹500?",
];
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
  const { messages, conversations, busy, mustConfirm } = chat;
  const oldChats = useRef<HTMLDivElement>(null);
  const endOfChat = useRef<HTMLDivElement>(null);
  const isEmpty = messages.length === 0 && waitingMessage === null && !chat.isOpening;

  useEffect(() => {
    endOfChat.current?.scrollIntoView({ block: "end" });
  }, [messages, mustConfirm, waitingMessage]);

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
            <h1>What shall I find for you?</h1>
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
              {mustConfirm && !busy && index === messages.length - 1 && (
                <div className="buttons">
                  <button className="primary" onClick={() => onSend("Yes")}>
                    Yes, place the order
                  </button>
                  <button onClick={() => onSend("No, don't order it.")}>No, not yet</button>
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
