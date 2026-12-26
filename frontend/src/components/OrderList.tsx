import type { OrderSummary } from "../types";

const STATUS_NAMES: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted by the restaurant",
  PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "On its way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
// The backend allows cancelling until the food leaves the restaurant.
const CAN_CANCEL = ["PLACED", "ACCEPTED", "PREPARING"];
const ORDERS_SHOWN = 3;

type Props = { orders: OrderSummary[]; onCancel: (id: string) => void };

export function OrderList({ orders, onCancel }: Props) {
  if (orders.length === 0) return null;
  return (
    <section className="orders">
      <h2>Your orders</h2>
      <ul>
        {orders.slice(0, ORDERS_SHOWN).map((order) => (
          <li key={order.id}>
            <strong>{order.restaurant_name}</strong> ₹{order.total}
            <br />
            {STATUS_NAMES[order.status]}
            {order.minutes_left > 0 && `, about ${order.minutes_left} min left`}
            {CAN_CANCEL.includes(order.status) && (
              <button className="link" onClick={() => onCancel(order.id)}>
                Cancel order
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
