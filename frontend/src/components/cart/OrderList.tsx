import type { OrderSummary } from "../../types/types";

// In the order in which they happen, and where the scooter is on the street (in %).
const STEPS: Record<string, { name: string; scooter: number }> = {
  PLACED: { name: "Placed", scooter: 1 },
  ACCEPTED: { name: "Accepted", scooter: 1 },
  PREPARING: { name: "Cooking", scooter: 1 },
  OUT_FOR_DELIVERY: { name: "On the way", scooter: 40 },
  DELIVERED: { name: "Delivered", scooter: 68 },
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
            <p className="order-title">
              <span>{order.restaurant_name}</span>
              <span className="price">₹{order.total}</span>
            </p>
            <p>
              {STEPS[order.status]?.name ?? "Cancelled"}
              {order.minutes_left > 0 && `, about ${order.minutes_left} min left`}
            </p>
            {order.minutes_left > 0 && <Street status={order.status} />}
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

// The scooter goes from the restaurant to your home. The text above says the same.
function Street({ status }: { status: string }) {
  const steps = Object.keys(STEPS);
  const current = steps.indexOf(status);
  return (
    <div aria-hidden="true">
      <div className="street">
        <div
          className={status === "OUT_FOR_DELIVERY" ? "scooter riding" : "scooter"}
          style={{ left: `${STEPS[status].scooter}%` }}
        />
      </div>
      <div className="progress">
        {steps.map((step, index) => (
          <span key={step} className={index <= current ? "reached" : ""} />
        ))}
      </div>
    </div>
  );
}
