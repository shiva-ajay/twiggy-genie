import { useState } from "react";

import { createMcpToken, MCP_URL } from "../api/api";
import { CopyBox } from "../components/shared/CopyBox";

const EXAMPLE = "YOUR_TOKEN"; // shown until there is a real one

// Only the beginning and the end, so nobody can read the token from the screen.
const hideMiddle = (token: string) => `${token.slice(0, 8)}••••••••••••••••${token.slice(-4)}`;

// Run in a terminal.
const claudeCommand = (token: string) =>
  `claude mcp add --transport http twiggy-genie ${MCP_URL} --header "Authorization: Bearer ${token}"`;

// Goes in the file ~/.cursor/mcp.json.
const cursorSettings = (token: string) => {
  const server = { url: MCP_URL, headers: { Authorization: `Bearer ${token}` } };
  return JSON.stringify({ mcpServers: { "twiggy-genie": server } }, null, 2);
};

type Props = { isGuest: boolean; onLogIn: () => void };

// How to order from Claude or Cursor. Everyone can read it, but a token needs a login.
// The token is only kept while this page is open.
export function ConnectPage({ isGuest, onLogIn }: Props) {
  const [token, setToken] = useState("");
  const [lastDay, setLastDay] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const tokenToCopy = token || EXAMPLE;
  const tokenToShow = token && !showToken ? hideMiddle(token) : tokenToCopy;

  async function create() {
    setBusy(true);
    setError("");
    try {
      const created = await createMcpToken();
      setToken(created.token);
      setLastDay(new Date(created.expires_at).toLocaleDateString("en-IN", { dateStyle: "long" }));
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="form-page">
      <h1>Order from your own AI app</h1>
      <p>
        Connect Claude Code or Cursor, and it can search, fill your cart and order for you. It
        follows your diet and allergies, just like Genie.
      </p>

      <h2>1. Create your token</h2>
      <p>The token tells us that a request comes from you, so your app never needs your password.</p>
      {isGuest && (
        <button className="primary" onClick={onLogIn}>
          Log in to create a token
        </button>
      )}
      {!isGuest && !token && (
        <button className="primary" disabled={busy} aria-busy={busy} onClick={create}>
          Create token
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {token && (
        <>
          <p className="warning">
            Keep it secret, like a password: anyone who has it can order as you. It works until{" "}
            {lastDay} and can’t be cancelled earlier. We don’t show it again after you leave this
            page.
          </p>
          <CopyBox label="token" shown={tokenToShow} text={token} />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={showToken}
              onChange={() => setShowToken(!showToken)}
            />
            Show token
          </label>
        </>
      )}

      <h2>2. Add it to your app</h2>
      <p>
        {token
          ? "Your token is already in the text you copy."
          : `Put your token in place of ${EXAMPLE}. Once you create one, we fill it in for you.`}
      </p>
      <h3>Claude Code</h3>
      <p>Run this in your terminal.</p>
      <CopyBox
        label="command"
        shown={claudeCommand(tokenToShow)}
        text={claudeCommand(tokenToCopy)}
      />
      <h3>Cursor</h3>
      <p>Add this to the file ~/.cursor/mcp.json.</p>
      <CopyBox
        label="settings"
        shown={cursorSettings(tokenToShow)}
        text={cursorSettings(tokenToCopy)}
      />
      <h3>Another app</h3>
      <p>It must support MCP over HTTP with a bearer token. Give it your token and this address.</p>
      <CopyBox label="address" shown={MCP_URL} text={MCP_URL} />

      <h2>3. Ask for food</h2>
      <p>
        Try “Order me something spicy under ₹300 on Twiggy”. Check the preview before you say yes.
      </p>
    </div>
  );
}
