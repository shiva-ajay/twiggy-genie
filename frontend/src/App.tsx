import { useEffect, useState } from "react";

import { getToken, removeToken, saveToken, whenLoggedOut } from "./api/api";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { useStore } from "./store/store";

export function App() {
  const [loggedIn, setLoggedIn] = useState(getToken() !== null);

  // The next user must never see this user's address, cart or safe dishes.
  const clear = useStore((store) => store.clear);

  function logIn(token: string) {
    clear();
    saveToken(token);
    setLoggedIn(true);
  }

  function logOut() {
    removeToken();
    clear();
    setLoggedIn(false);
  }

  useEffect(() => whenLoggedOut(logOut), []);

  return loggedIn ? <HomePage onLogOut={logOut} /> : <LoginPage onLogin={logIn} />;
}
