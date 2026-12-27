import "@fontsource/baloo-2/600.css";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/600.css";
import "./styles/styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createTestUser, getToken, saveToken } from "./api/api";
import { App } from "./App";

// Log in as a test user by itself while testing. DEV is false in the built app that we
// deploy, so visitors of the real website are guests until they log in.
const skipLogin = import.meta.env.DEV && import.meta.env.VITE_SKIP_LOGIN === "true";
if (skipLogin && !getToken()) {
  try {
    saveToken((await createTestUser()).token);
  } catch {
    // The backend isn't running. The home page will say so.
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
