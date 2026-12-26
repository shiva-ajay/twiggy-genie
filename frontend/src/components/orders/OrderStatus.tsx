import { useEffect, useState } from "react";

import type { OrderSummary } from "../../types/types";

// In the order in which they happen, and where the scooter is on the street (in %).
export const STEPS: Record<string, { name: string; scooter: number }> = {
  PLACED: { name: "Placed", scooter: 1 },
  ACCEPTED: { name: "Accepted", scooter: 1 },
  PREPARING: { name: "Cooking", scooter: 1 },
  OUT_FOR_DELIVERY: { name: "On the way", scooter: 40 },
  DELIVERED: { name: "Delivered", scooter: 68 },
};

// The backend allows cancelling until the food leaves the restaurant.
export const canCancel = (order: OrderSummary) =>
  ["PLACED", "ACCEPTED", "PREPARING"].includes(order.status);

export function describeStatus(order: OrderSummary): string {
  const name = STEPS[order.status]?.name ?? "Cancelled";
  return order.minutes_left > 0 ? `${name}, about ${order.minutes_left} min left` : name;
}

// The scooter goes from the restaurant to your home. The text beside it says the same.
export function Street({ status }: { status: string }) {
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

// Counts down between the backend's answers. Deliveries are simulated, so clock_speed can
// make this clock faster than a real one.
export function Countdown({ order }: { order: OrderSummary }) {
  const [secondsLeft, setSecondsLeft] = useState(order.seconds_left);

  useEffect(() => {
    const start = Date.now();
    const update = () => {
      const passed = ((Date.now() - start) / 1000) * order.clock_speed;
      setSecondsLeft(Math.max(0, Math.round(order.seconds_left - passed)));
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [order]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  return (
    <p className="countdown" role="timer">
      {minutes}:{seconds}
    </p>
  );
}
