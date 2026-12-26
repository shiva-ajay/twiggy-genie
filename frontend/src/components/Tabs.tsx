import { Icon, type IconName } from "./Icon";

export type Tab = IconName;
const NAMES: Record<Tab, string> = {
  food: "Food",
  genie: "Genie",
  cart: "Cart",
  profile: "Profile",
};

type Props = { open: Tab; dishCount: number; onOpen: (tab: Tab) => void };

// At the bottom on phones, at the top on computers. "Cart" opens the drawer, not a page.
export function Tabs({ open, dishCount, onOpen }: Props) {
  return (
    <nav className="tabs">
      {(Object.keys(NAMES) as Tab[]).map((tab) => (
        <button
          key={tab}
          className={`tab tab-${tab}`}
          aria-current={tab === open}
          onClick={() => onOpen(tab)}
        >
          <Icon name={tab} />
          {NAMES[tab]}
          {tab === "cart" && dishCount > 0 && (
            <span className="count" key={dishCount}>
              {dishCount}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
