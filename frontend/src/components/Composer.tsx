import { type FormEvent, type KeyboardEvent, useId, useState } from "react";

type Props = { busy: boolean; placeholder?: string; onSend: (message: string) => void };

const HINT = "Ask for a dish, a price or a time";

// The box where the user types to Genie. It is on the Food and the Genie page.
export function Composer({ busy, placeholder = HINT, onSend }: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const canSend = !busy && text.trim() !== "";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    onSend(text);
    setText("");
  }

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    // While typing Hindi or Telugu, Enter may only choose a word.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form className="composer" onSubmit={submit}>
      <label className="visually-hidden" htmlFor={id}>
        Message to Genie
      </label>
      <textarea
        id={id}
        rows={1}
        maxLength={2000}
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKey}
      />
      <button className="primary" disabled={!canSend}>
        Send
      </button>
    </form>
  );
}
