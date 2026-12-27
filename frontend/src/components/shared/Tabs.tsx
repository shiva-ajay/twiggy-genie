import { useStore } from "../../store/store";
import { Avatar } from "../profile/AvatarPicker";
import { Icon, type IconName } from "./Icon";

export type Tab = IconName;
const NAMES: Record<Tab, string> = {
  food: "Food",
  genie: "Genie",
  cart: "Cart",
  orders: "Orders",
  connect: "Connect",
  profile: "Profile",
};

type Props = { open: Tab; isGuest: boolean; dishCount: number; onOpen: (tab: Tab) => void };

// At the bottom on phones, at the top on computers. "Cart" opens the drawer, not a page.
// A guest has no profile, so that tab says "Log in".
export function Tabs({ open, isGuest, dishCount, onOpen }: Props) {
  const avatar = useStore((store) => store.profile?.avatar);
  return (
    <nav className="tabs">
      {(Object.keys(NAMES) as Tab[]).map((tab) => (
        <button
          key={tab}
          className={`tab tab-${tab}`}
          aria-current={tab === open}
          onClick={() => onOpen(tab)}
        >
          {tab === "profile" && avatar ? <Avatar name={avatar} /> : <Icon name={tab} />}
          {tab === "profile" && isGuest ? "Log in" : NAMES[tab]}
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
