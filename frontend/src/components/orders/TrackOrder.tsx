import type { ReactNode } from "react";

import type { OrderSummary } from "../../types/types";
import { Countdown, describeStatus, STEPS, Street } from "./OrderStatus";

type Props = { order: OrderSummary; onBack: () => void; children: ReactNode };

// One order: how long until it arrives, and what has happened so far.
export function TrackOrder({ order, onBack, children }: Props) {
  const isComing = order.minutes_left > 0;
  const steps = Object.keys(STEPS);
  const current = steps.indexOf(order.status);
  return (
    <section className="page order-page">
      <button className="link" onClick={onBack}>
        Back to your orders
      </button>
      <h2>{isComing ? "Your food arrives in" : describeStatus(order)}</h2>
      {isComing && (
        <>
          <Countdown order={order} />
          <Street status={order.status} />
          <ol className="order-steps">
            {steps.map((step, index) => (
              <li
                key={step}
                className={index <= current ? "reached" : ""}
                aria-current={index === current ? "step" : undefined}
              >
                {STEPS[step].name}
              </li>
            ))}
          </ol>
        </>
      )}
      <div className="box receipt">
        <h3>{order.restaurant_name}</h3>
        <ul>
          {order.items.map((item) => (
            <li key={item.dish_id} className="order-title">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span className="price">₹{item.line_total}</span>
            </li>
          ))}
        </ul>
        <p className="total">
          <span>Total</span>
          <span>₹{order.total}</span>
        </p>
        {order.address && <p className="facts">Deliver to {order.address}</p>}
      </div>
      {children}
    </section>
  );
}
