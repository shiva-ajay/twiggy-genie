import { useState } from "react";

// `shown` is what people see, `text` is what gets copied. They differ while the token is hidden.
type Props = { label: string; shown: string; text: string };

const MESSAGE_MS = 2000;

export function CopyBox({ label, shown, text }: Props) {
  const [message, setMessage] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Copied");
    } catch {
      setMessage("Couldn't copy. Select the text and copy it yourself.");
    }
    setTimeout(() => setMessage(""), MESSAGE_MS);
  }

  return (
    <div className="copy-box">
      <pre className="box" tabIndex={0}>
        {shown}
      </pre>
      <button onClick={copy}>Copy {label}</button>
      <span role="status">{message}</span>
    </div>
  );
}
