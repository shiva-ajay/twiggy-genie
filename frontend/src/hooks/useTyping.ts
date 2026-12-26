import { useEffect, useRef, useState } from "react";

const TICK_MS = 30; // how often more text appears

// Shows a reply word by word. The AI often sends its whole reply within a fraction of a
// second, which would look like a pop-up. A message that is already complete, such as one
// from an old chat, shows all its text at once.
export function useTyping(text: string) {
  const [count, setCount] = useState(text.length); // how many letters are visible
  const length = useRef(text.length); // the timer reads this, because the text still grows
  length.current = text.length;
  const isTyping = count < text.length;

  useEffect(() => {
    if (!isTyping) return;
    if (hasNoMotion()) return setCount(length.current);
    const timer = setInterval(() => {
      // The more text is waiting, the faster it goes, so long replies don't take long.
      setCount((now) => Math.min(length.current, now + 1 + (length.current - now) / 30));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isTyping]);

  return { shown: isTyping ? cutAtWord(text, count) : text, isTyping };
}

function cutAtWord(text: string, count: number): string {
  const shown = text.slice(0, text.lastIndexOf(" ", count) + 1).trimEnd();
  // "**Total" would show its stars until the closing ones arrive, so close it here.
  const isBoldOpen = shown.split("**").length % 2 === 0;
  return isBoldOpen ? `${shown}**` : shown;
}

// The user can turn animations off in our app or on their device.
function hasNoMotion(): boolean {
  const isOff = document.documentElement.classList.contains("still");
  return isOff || matchMedia("(prefers-reduced-motion: reduce)").matches;
}
