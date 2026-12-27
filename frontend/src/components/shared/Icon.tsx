const SHAPES = {
  food: "M4 11L12 4L20 11V20H14V14H10V20H4Z",
  genie: "M4 5H20V16H11L6 20V16H4Z",
  cart: "M5 9H19L20 20H4ZM8.5 9a3.5 4.5 0 0 1 7 0",
  orders: "M6 3H18V21L15 19L12 21L9 19L6 21ZM9 8H15M9 12H15",
  connect: "M7 9H17V13a5 5 0 0 1-10 0ZM9 9V3M15 9V3M12 18V22", // a plug
  profile: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8ZM4 20a8 6 0 0 1 16 0Z",
};
export type IconName = keyof typeof SHAPES;

// A thin outline. styles.css fills it when its tab is open.
export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={SHAPES[name]} />
    </svg>
  );
}
