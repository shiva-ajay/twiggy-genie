const STEPS = [
  {
    title: "Say it your way",
    text: "“Spicy, under ₹300, in half an hour” is enough. No menus to search.",
  },
  {
    title: "Genie checks every dish",
    text: "Your diet and allergies count for every search and every cart.",
  },
  {
    title: "You say yes",
    text: "First you see the dishes, the total and the address. Then the scooter leaves.",
  },
];

// The end of the home page. The scooter rides home while you scroll (see styles.css).
export function HowItWorks({ onConnect }: { onConnect: () => void }) {
  return (
    <section className="how">
      <h2>From your words to your door</h2>
      <div className="journey" aria-hidden="true">
        <div className="street">
          <div className="scooter" />
        </div>
      </div>
      <ol>
        {STEPS.map(({ title, text }) => (
          <li key={title}>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <p className="also">
        You can also order from Claude or Cursor, through MCP.{" "}
        <button className="link" onClick={onConnect}>
          Connect your app
        </button>
      </p>
    </section>
  );
}
