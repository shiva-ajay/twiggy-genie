import { useEffect, useState } from "react";

import { getToken, removeToken, saveToken, whenLoggedOut } from "./api";
import { ChatPage } from "./pages/ChatPage";
import { LoginPage } from "./pages/LoginPage";
import { ProfilePage } from "./pages/ProfilePage";

export function App() {
  const [loggedIn, setLoggedIn] = useState(getToken() !== null);
  const [page, setPage] = useState<"chat" | "profile">("chat");

  function logIn(token: string) {
    saveToken(token);
    setPage("chat");
    setLoggedIn(true);
  }

  function logOut() {
    removeToken();
    setLoggedIn(false);
  }

  useEffect(() => whenLoggedOut(logOut), []);

  if (!loggedIn) return <LoginPage onLogin={logIn} />;

  return (
    <div className="app">
      <header className="top-bar">
        <span className="brand">Twiggy Genie</span>
        <nav>
          <button aria-current={page === "chat"} onClick={() => setPage("chat")}>
            Chat
          </button>
          <button aria-current={page === "profile"} onClick={() => setPage("profile")}>
            Profile
          </button>
          <button onClick={logOut}>Log out</button>
        </nav>
      </header>
      {/* The chat stays loaded behind the profile, so a reply isn't interrupted. */}
      <ChatPage visible={page === "chat"} />
      {page === "profile" && <ProfilePage />}
    </div>
  );
}
