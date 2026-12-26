// Grey shapes that stand in for the real content while it loads. They use the same
// styles as the real cards, so the page doesn't jump when the content arrives.
// "inert" and "aria-hidden" hide them from the keyboard and from screen readers.

// One line of text. The width is a percentage.
const Bar = ({ width }: { width: number }) => (
  <span className="bar" style={{ width: `${width}%` }} />
);

const times = (count: number) => Array.from({ length: count }, (_, index) => index);

export function RestaurantSkeletons({ count }: { count: number }) {
  return (
    <ul className="shops skeleton" inert aria-hidden="true">
      {times(count).map((index) => (
        <li key={index}>
          <div className="shop">
            <div className="window block" />
            <h3>
              <Bar width={60} />
            </h3>
            <p>
              <Bar width={75} />
            </p>
            <ul className="prices">
              {[90, 70, 80].map((width) => (
                <li key={width}>
                  <Bar width={width} />
                </li>
              ))}
            </ul>
            <p className="from">
              <Bar width={45} />
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function DishSkeletons({ count }: { count: number }) {
  return (
    <div className="dishes skeleton" inert aria-hidden="true">
      {times(count).map((index) => (
        <div key={index} className="dish">
          <h4>
            <Bar width={80} />
          </h4>
          <div>
            {[45, 70, 85, 75].map((width) => (
              <p key={width}>
                <Bar width={width} />
              </p>
            ))}
          </div>
          <span className="picture block" />
        </div>
      ))}
    </div>
  );
}

// The coloured squares on the start page.
export function TileSkeletons({ count, kind }: { count: number; kind: "dish-links" | "cuisines" }) {
  return (
    <ul className={`${kind} skeleton`} inert aria-hidden="true">
      {times(count).map((index) => (
        <li key={index}>
          <a>
            <span className="tile block" />
            {kind === "dish-links" && <Bar width={55} />}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function MenuSkeleton() {
  return (
    <>
      <div className="shop-front block skeleton" aria-hidden="true" />
      <DishSkeletons count={6} />
    </>
  );
}

export function CartSkeleton() {
  return (
    <section className="cart box skeleton" inert aria-hidden="true">
      {[50, 35, 90, 90, 60].map((width, index) => (
        <p key={index}>
          <Bar width={width} />
        </p>
      ))}
    </section>
  );
}

export function ChatSkeleton() {
  return (
    <ul className="skeleton" inert aria-hidden="true">
      {["user", "from-genie", "user", "from-genie"].map((side, index) => (
        <li key={index} className={`message ${side}`}>
          {side === "from-genie" && <span className="face block" />}
          <div className="lines">
            <Bar width={100} />
            {side === "from-genie" && <Bar width={70} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

// The scooter rides while something loads. Screen readers read the text.
export function Loading({ text }: { text: string }) {
  return (
    <p className="loading" role="status">
      <span className="scooter riding" aria-hidden="true" />
      {text}
    </p>
  );
}
