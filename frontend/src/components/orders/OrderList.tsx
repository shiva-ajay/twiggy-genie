import type { OrderSummary } from "../../types/types";
import { canCancel, describeStatus, Street } from "./OrderStatus";

const ORDERS_SHOWN = 3;

type Props = {
  orders: OrderSummary[];
  onCancel: (id: string) => void;
  onOpen: (id: string | null) => void; // null = the page with all orders
};

// The latest orders, below the cart.
export function OrderList({ orders, onCancel, onOpen }: Props) {
  if (orders.length === 0) return null;
  return (
    <section className="orders">
      <h2>Your orders</h2>
      <ul>
        {orders.slice(0, ORDERS_SHOWN).map((order) => (
          <li key={order.id}>
            <p className="order-title">
              <span>{order.restaurant_name}</span>
              <span className="price">₹{order.total}</span>
            </p>
            <p>{describeStatus(order)}</p>
            {order.minutes_left > 0 && <Street status={order.status} />}
            {order.minutes_left > 0 && (
              <button className="link" onClick={() => onOpen(order.id)}>
                Track order
              </button>
            )}
            {canCancel(order) && (
              <button className="link" onClick={() => onCancel(order.id)}>
                Cancel order
              </button>
            )}
          </li>
        ))}
      </ul>
      <button onClick={() => onOpen(null)}>See all orders</button>
    </section>
  );
}
