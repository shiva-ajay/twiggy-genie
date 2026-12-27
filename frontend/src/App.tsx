import { useEffect, useState } from "react";

import { getToken, removeToken, saveToken, whenLoggedOut } from "./api/api";
import type { Tab } from "./components/shared/Tabs";
import { usePlace } from "./hooks/usePlace";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { useStore } from "./store/store";

// Everyone can look at the food. The cart, Genie, orders and profile need a login.
export function App() {
  const [loggedIn, setLoggedIn] = useState(getToken() !== null);
  // Why we show the login page, such as "Log in to add dishes". null = we don't show it.
  const [loginReason, setLoginReason] = useState<string | null>(null);
  const [firstTab, setFirstTab] = useState<Tab>("food"); // what to show after the login page
  const place = usePlace();

  // The next user must never see this user's address, cart or safe dishes.
  const clear = useStore((store) => store.clear);

  function logIn(token: string) {
    clear();
    saveToken(token);
    setLoggedIn(true);
    setLoginReason(null);
  }

  function askToLogIn(reason: string, backTo: Tab = "food") {
    setLoginReason(reason);
    setFirstTab(backTo);
  }

  function logOut() {
    setFirstTab("food");
    removeToken();
    clear();
    setLoggedIn(false);
  }

  useEffect(
    () =>
      whenLoggedOut(() => {
        logOut();
        setLoginReason("Please log in again.");
      }),
    [],
  );

  useEffect(() => setLoginReason(null), [place]); // the browser's Back button

  if (loginReason !== null) {
    function goBack() {
      setLoginReason(null);
      setFirstTab("food");
    }
    return <LoginPage reason={loginReason} onLogin={logIn} onBack={goBack} />;
  }
  return (
    <HomePage
      key={String(loggedIn)} // start again after logging in or out
      isGuest={!loggedIn}
      firstTab={firstTab}
      onNeedLogin={askToLogIn}
      onLogOut={logOut}
    />
  );
}
