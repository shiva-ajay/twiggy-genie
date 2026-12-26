import { useState } from "react";

import { chat, type ChatEvent, getConversation, getConversations } from "../api/api";
import type { Cart, ConversationSummary, Message } from "../types/types";

type Options = {
  onCart: (cart: Cart) => void;
  onOrderPlaced: () => void;
  onError: (message: string) => void;
};

export function newMessage(role: Message["role"], content: string): Message {
  return { role, content, tool_trace: null };
}

// Everything about the conversation with Genie: the messages and what happens to them.
export function useChat({ onCart, onOrderPlaced, onError }: Options) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false); // Genie is answering
  const [isOpening, setIsOpening] = useState(false); // an old chat is loading
  const [mustConfirm, setMustConfirm] = useState(false); // Genie waits for a yes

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
        return onCart(data);
      case "confirmation_required":
        return setMustConfirm(true);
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
    setMustConfirm(false);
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
    setMustConfirm(false);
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
    mustConfirm,
    loadConversations,
    send,
    open,
    // The order that Genie showed is out of date, because the cart or profile changed.
    forgetOrder: () => setMustConfirm(false),
  };
}

export type Chat = ReturnType<typeof useChat>;
