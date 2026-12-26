import "@fontsource/baloo-2/600.css";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/600.css";
import "./styles/styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createTestUser, getToken, saveToken } from "./api/api";
import { App } from "./App";

// Skip the login page while testing. DEV is false in the built app that we
// deploy, so the real website always shows the login page.
const skipLogin = import.meta.env.DEV && import.meta.env.VITE_SKIP_LOGIN === "true";
if (skipLogin && !getToken()) {
  try {
    saveToken((await createTestUser()).token);
  } catch {
    // The backend isn't running. The login page will say so.
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
