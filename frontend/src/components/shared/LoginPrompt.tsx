type Props = { title: string; text: string; onLogIn: () => void };

// What a guest sees instead of their cart or orders.
export function LoginPrompt({ title, text, onLogIn }: Props) {
  return (
    <section className="page login-prompt">
      <h2>{title}</h2>
      <p>{text}</p>
      <button className="primary" onClick={onLogIn}>
        Log in
      </button>
    </section>
  );
}
