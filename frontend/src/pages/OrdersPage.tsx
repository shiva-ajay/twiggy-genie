import { canCancel, describeStatus } from "../components/orders/OrderStatus";
import { TrackOrder } from "../components/orders/TrackOrder";
import { Loading } from "../components/shared/Skeleton";
import { getPicture } from "../data/pictures";
import { useStore } from "../store/store";
import type { OrderSummary } from "../types/types";

type Props = {
  busy: boolean;
  openId: string | null; // the order to track, or null for the whole list
  onOpen: (id: string | null) => void;
  onCancel: (id: string) => void;
  onOrderAgain: (order: OrderSummary) => void;
};

export function OrdersPage({ busy, openId, onOpen, onCancel, onOrderAgain }: Props) {
  const orders = useStore((store) => store.orders);
  const isLoading = useStore((store) => store.cart === null); // loaded together with the orders
  const city = useStore((store) => store.profile?.city);

  // The buttons below an order, in the list and on its own page.
  function showButtons(order: OrderSummary) {
    return (
      <div className="buttons">
        {order.minutes_left > 0 && order.id !== openId && (
          <button className="primary" onClick={() => onOpen(order.id)}>
            Track order
          </button>
        )}
        {canCancel(order) && <button onClick={() => onCancel(order.id)}>Cancel order</button>}
        {order.minutes_left === 0 &&
          (order.city === city ? (
            <button disabled={busy} onClick={() => onOrderAgain(order)}>
              Order again
            </button>
          ) : (
            <p className="facts">
              This restaurant is in {order.city}, so it doesn’t deliver to {city}.
            </p>
          ))}
      </div>
    );
  }

  const opened = orders.find((order) => order.id === openId);
  if (opened) {
    return (
      <TrackOrder order={opened} onBack={() => onOpen(null)}>
        {showButtons(opened)}
      </TrackOrder>
    );
  }

  return (
    <section className="page order-page">
      <h2>Your orders</h2>
      {isLoading && <Loading text="Getting your orders" />}
      {!isLoading && orders.length === 0 && (
        <p>You haven’t ordered yet. Pick a dish, or ask Genie. Your orders are kept here.</p>
      )}
      <ul className="history">
        {orders.map((order) => (
          <li key={order.id} className="box">
            <p className="order-title">
              <span>{order.restaurant_name}</span>
              <span className="price">₹{order.total}</span>
            </p>
            <p className="facts">
              {formatDate(order.placed_at)}. {describeStatus(order)}
            </p>
            <ul>
              {order.items.map((item) => (
                <li key={item.dish_id}>
                  <img src={getPicture(item.name)} alt="" width={48} height={48} />
                  {item.quantity} × {item.name}
                </li>
              ))}
            </ul>
            {showButtons(order)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function formatDate(date: string): string {
  return new Date(date).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}
