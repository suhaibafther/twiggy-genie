import {
  Bike,
  Check,
  ChefHat,
  ClipboardCheck,
  MapPin,
  PackageCheck,
  ReceiptText,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { cancelOrder, listOrders, subscribeOrderEvents, trackOrder } from "../api";
import type { Order, OrderStatus, Profile } from "../types";
import { rupees } from "../types";
import { ConfettiLite } from "./bits";
import { FoodArt } from "./FoodArt";

const FLOW: { status: OrderStatus; label: string; Icon: typeof ReceiptText }[] = [
  { status: "PLACED", label: "Placed", Icon: ReceiptText },
  { status: "ACCEPTED", label: "Accepted", Icon: ClipboardCheck },
  { status: "PREPARING", label: "Preparing", Icon: ChefHat },
  { status: "OUT_FOR_DELIVERY", label: "Out for delivery", Icon: Bike },
  { status: "DELIVERED", label: "Delivered", Icon: PackageCheck },
];

export function Tracking({
  token,
  profile,
  orderId,
  onSelectOrder,
  onAskGenie,
}: {
  token: string;
  profile: Profile;
  orderId: string | null;
  onSelectOrder: (orderId: string) => void;
  onAskGenie: () => void;
}) {
  const [order, setOrder] = useState<Order | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh list when status changes
  useEffect(() => {
    listOrders(token)
      .then(setOrders)
      .catch(() => setOrders([]));
  }, [token, order?.status]);

  useEffect(() => {
    if (!orderId) {
      setOrder(null);
      return;
    }
    let cancelled = false;
    const load = () =>
      trackOrder(token, orderId)
        .then((o) => {
          if (!cancelled) {
            setOrder(o);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this order.");
        });
    load();
    // Phase 5: live SSE push replaces polling. If the stream drops
    // before the order finishes, fall back to the Phase 4 poll.
    let timer: ReturnType<typeof setInterval> | undefined;
    const unsubscribe = subscribeOrderEvents(
      token,
      orderId,
      (o) => {
        if (!cancelled) {
          setOrder(o);
          setError(null);
        }
      },
      () => {
        if (!cancelled && !timer) timer = setInterval(load, 3000);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
      if (timer) clearInterval(timer);
    };
  }, [token, orderId]);

  const currentIndex = order ? FLOW.findIndex((s) => s.status === order.status) : -1;
  const finished = order?.status === "DELIVERED" || order?.status === "CANCELLED";

  return (
    <div className="screen">
      <p className="eyebrow">
        <MapPin size={15} aria-hidden="true" /> Live order tracking
      </p>
      <h1>Track your order</h1>
      {orders.length > 1 && (
        <label className="order-picker">
          Order
          <select value={orderId ?? ""} onChange={(e) => onSelectOrder(e.target.value)}>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.id} · {o.restaurantName} · {o.status.replaceAll("_", " ").toLowerCase()}
              </option>
            ))}
          </select>
        </label>
      )}

      {error ? (
        <div className="state-box" role="alert">
          <p>{error}</p>
        </div>
      ) : !orderId ? (
        <div className="state-box empty-state">
          <PackageCheck size={34} strokeWidth={1.8} aria-hidden="true" />
          <p>No order yet. When you confirm one with Genie, its route will appear here.</p>
          <button type="button" className="secondary-btn" onClick={onAskGenie}>
            Ask Genie to order
          </button>
        </div>
      ) : order === null ? (
        <div role="status" aria-busy="true" aria-label="Loading order">
          <div className="skeleton-row tall" />
          <div className="skeleton-row" />
        </div>
      ) : (
        <>
          <p className="muted">
            Order {order.id} from {order.restaurantName}, delivering to {profile.address}.
          </p>
          {order.status === "CANCELLED" ? (
            <div className="state-box" role="status">
              <p>
                <strong>This order was cancelled.</strong> Nothing will be delivered or charged in this demo.
              </p>
            </div>
          ) : (
            <>
              <div className="order-success">
                {order.status === "PLACED" && <ConfettiLite key={order.id} />}
                <p className="eta-label">
                  {order.status === "DELIVERED"
                    ? "Delivered"
                    : order.status === "PLACED"
                      ? "Order placed — arriving in about"
                      : "Arriving in about"}
                </p>
                <p className="eta-big">
                  {order.status === "DELIVERED" ? "Enjoy your meal" : `${order.etaMinutes} min`}
                </p>
              </div>
              <ol className="route" aria-label="Order progress">
                {FLOW.map((step, i) => {
                  const state = i < currentIndex ? "done" : i === currentIndex ? "current" : "upcoming";
                  return (
                    <li
                      key={step.status}
                      className={`route-stop ${state}`}
                      aria-current={state === "current" ? "step" : undefined}
                    >
                      <span className="route-dot" aria-hidden="true">
                        {state === "done" ? (
                          <Check size={15} strokeWidth={3} aria-hidden="true" />
                        ) : (
                          <step.Icon size={15} strokeWidth={2.2} aria-hidden="true" />
                        )}
                      </span>
                      <span className="route-label">
                        {step.label}
                        {state === "current" && <span className="route-current"> (current)</span>}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <p className="muted small" role="status">
                {finished ? "This order is complete." : "Live updates are pushed here as your order moves."}
              </p>
            </>
          )}

          <section className="order-recap" aria-label="Order summary">
            <h2>Order summary</h2>
            <ul className="cart-items">
              {order.lines.map((line) => (
                <li key={line.dishId}>
                  <FoodArt name={line.name} seed={line.dishId} variant="thumb" />
                  <span className="cart-item-name">
                    {line.name} × {line.quantity}
                  </span>
                  <span className="price">{rupees(line.unitPrice * line.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="totals">
              <div>
                <dt>Subtotal</dt>
                <dd className="price">{rupees(order.subtotal)}</dd>
              </div>
              <div>
                <dt>Delivery fee</dt>
                <dd className="price">{order.deliveryFee === 0 ? "Free" : rupees(order.deliveryFee)}</dd>
              </div>
              <div>
                <dt>Tax (5%)</dt>
                <dd className="price">{rupees(order.tax)}</dd>
              </div>
              <div className="totals-grand">
                <dt>Total</dt>
                <dd className="price">{rupees(order.total)}</dd>
              </div>
            </dl>
          </section>

          {(order.status === "PLACED" || order.status === "ACCEPTED") && (
            <button
              type="button"
              className="danger-btn"
              onClick={() => {
                cancelOrder(token, order.id)
                  .then(setOrder)
                  .catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : "Could not cancel this order."),
                  );
              }}
            >
              <XCircle size={17} aria-hidden="true" /> Cancel this order
            </button>
          )}
        </>
      )}
    </div>
  );
}
