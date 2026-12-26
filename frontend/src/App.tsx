import { useEffect, useState } from "react";

import { getToken, removeToken, saveToken, whenLoggedOut } from "./api";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";

export function App() {
  const [loggedIn, setLoggedIn] = useState(getToken() !== null);

  function logIn(token: string) {
    saveToken(token);
    setLoggedIn(true);
  }

  function logOut() {
    removeToken();
    setLoggedIn(false);
  }

  useEffect(() => whenLoggedOut(logOut), []);

  return loggedIn ? <HomePage onLogOut={logOut} /> : <LoginPage onLogin={logIn} />;
}
