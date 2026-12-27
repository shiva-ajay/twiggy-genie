import { useState } from "react";

import { chat, type ChatEvent, getConversation, getConversations } from "../api/api";
import type { Cart, ConversationSummary, Message } from "../types/types";

type Options = {
  onCart: (cart: Cart) => void;
  onProfileChanged: () => void; // Genie saved an allergy in the profile
  onOrderPlaced: () => void;
  onError: (message: string) => void;
};

// What Genie wants a yes for: placing the order, or replacing the cart.
type Question = "order" | "cart" | null;

export function newMessage(role: Message["role"], content: string): Message {
  return { role, content, tool_trace: null };
}

// Everything about the conversation with Genie: the messages and what happens to them.
export function useChat({ onCart, onProfileChanged, onOrderPlaced, onError }: Options) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false); // Genie is answering
  const [isOpening, setIsOpening] = useState(false); // an old chat is loading
  const [question, setQuestion] = useState<Question>(null);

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
      case "token_undo": // the main AI failed halfway, and the backup starts again
        return changeReply((reply) => ({
          ...reply,
          content: reply.content.slice(0, -data.text.length),
        }));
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
        return onCart(data);
      case "profile_updated":
        return onProfileChanged();
      case "confirmation_required":
        return setQuestion("order");
      case "cart_question":
        return setQuestion("cart");
      case "order_placed":
        return onOrderPlaced();
      case "done": // the complete reply replaces the pieces
        return changeReply((reply) => ({ ...reply, content: data.reply }));
      case "error":
        return onError(data.message);
    }
  }

  async function loadConversations() {
    setConversations(await getConversations());
  }

  async function send(text: string) {
    setBusy(true);
    setQuestion(null);
    setMessages((all) => [...all, newMessage("user", text), newMessage("assistant", "")]);
    try {
      await chat(text, conversationId, handleEvent);
      await loadConversations();
    } catch (problem) {
      onError((problem as Error).message);
    }
    // If Genie couldn't answer, don't leave an empty reply behind.
    setMessages((all) => all.filter((item) => item.content || item.tool_trace));
    setBusy(false);
  }

  // null starts a new conversation.
  async function open(id: string | null) {
    setQuestion(null);
    setConversationId(id);
    setMessages([]);
    if (id === null) return;
    setIsOpening(true);
    try {
      setMessages((await getConversation(id)).messages);
    } finally {
      setIsOpening(false);
    }
  }

  return {
    conversationId,
    conversations,
    messages,
    busy: busy || isOpening,
    isOpening,
    question,
    loadConversations,
    send,
    open,
    // Genie's question is out of date, because the cart or profile changed.
    forgetQuestion: () => setQuestion(null),
  };
}

export type Chat = ReturnType<typeof useChat>;
