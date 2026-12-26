import Markdown from "react-markdown";

import type { Message, ToolCall } from "../types";

const TOOL_NAMES: Record<string, string> = {
  search_restaurants: "Searched restaurants",
  get_menu: "Read the menu",
  add_to_cart: "Changed your cart",
  view_cart: "Checked your cart",
  preview_order: "Prepared the order",
  place_order: "Placed the order",
  track_order: "Checked the order",
  cancel_order: "Cancelled the order",
};

export function MessageBubble({ message }: { message: Message }) {
  return (
    <li className={`message ${message.role}`}>
      {message.tool_trace && message.tool_trace.length > 0 && (
        <ul className="tools" aria-label="What Genie did">
          {message.tool_trace.map((call, index) => (
            <li key={index} className={call.ok === false ? "refused" : ""}>
              {describe(call)}
            </li>
          ))}
        </ul>
      )}
      {message.role === "user" ? (
        <p>{message.content}</p>
      ) : (
        // No links or images: the AI's text must not load anything from other sites.
        <Markdown disallowedElements={["a", "img"]} unwrapDisallowed>
          {message.content}
        </Markdown>
      )}
    </li>
  );
}

function describe(call: ToolCall): string {
  const name = TOOL_NAMES[call.tool] ?? call.tool;
  if (call.ok === undefined) return `${name}…`; // still running
  if (call.ok) return name;
  // "ALLERGEN_BLOCKED: Lemon Rice can't..." -> without the code
  return `Refused: ${call.error?.replace(/^[A-Z_]+: /, "")}`;
}
