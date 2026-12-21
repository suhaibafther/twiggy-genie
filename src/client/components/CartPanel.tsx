import { ReceiptText, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import type { Cart } from "../types";
import { rupees } from "../types";
import { Stepper } from "./bits";
import { FoodArt } from "./FoodArt";

/**
 * The steel tiffin signature: one tier per distinct dish, up to four,
 * then "+N more". Only two animations in the whole app live here —
 * a new tier dropping in, and the clasp closing on a confirmed order.
 */
export function Tiffin({ dishCount, claspClosed }: { dishCount: number; claspClosed: boolean }) {
  const tiers = Math.min(dishCount, 4);
  const extra = dishCount - tiers;
  const tierHeight = 17;
  const top = 34;
  const height = top + Math.max(tiers, 1) * tierHeight + 14;
  return (
    <figure
      className="tiffin"
      aria-label={
        dishCount === 0 ? "Empty tiffin" : `Tiffin with ${dishCount} dish${dishCount === 1 ? "" : "es"}`
      }
    >
      <svg
        viewBox={`0 0 120 ${height}`}
        width="84"
        height={Math.round(height * 0.7)}
        aria-hidden="true"
        focusable="false"
      >
        {/* handle */}
        <path
          d="M38 30 Q60 2 82 30"
          fill="none"
          stroke="#152321"
          strokeOpacity="0.55"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {/* lid */}
        <rect
          x="26"
          y={top - 10}
          width="68"
          height="12"
          rx="6"
          fill="#FFFFFF"
          stroke="#152321"
          strokeOpacity="0.35"
          strokeWidth="2"
        />
        {tiers === 0 ? (
          <rect
            x="26"
            y={top + 2}
            width="68"
            height={tierHeight}
            rx="6"
            fill="#EEF3F0"
            stroke="#152321"
            strokeOpacity="0.25"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
        ) : (
          Array.from({ length: tiers }, (_, i) => (
            <g
              key={`tier-${dishCount}-${["top", "second", "third", "bottom"][i]}`}
              className={i === tiers - 1 ? "tiffin-tier-new" : undefined}
            >
              <rect
                x="26"
                y={top + 2 + i * tierHeight}
                width="68"
                height={tierHeight - 3}
                rx="6"
                fill="#FFFFFF"
                stroke="#152321"
                strokeOpacity="0.35"
                strokeWidth="2"
              />
              <rect
                x="26"
                y={top + 2 + i * tierHeight}
                width="68"
                height="5"
                rx="2.5"
                fill="#F0B429"
                fillOpacity="0.55"
              />
            </g>
          ))
        )}
        {/* clasp: rotates shut only when an order is confirmed */}
        <g className={claspClosed ? "tiffin-clasp-closed" : "tiffin-clasp"}>
          <rect x="54" y={top - 4} width="12" height="20" rx="4" fill="#9E174E" />
          <circle cx="60" cy={top + 10} r="3" fill="#FFFFFF" />
        </g>
      </svg>
      {extra > 0 && <figcaption className="tiffin-more">+{extra} more</figcaption>}
    </figure>
  );
}

export interface CartPanelProps {
  cart: Cart;
  budget: number;
  claspClosed: boolean;
  busy: boolean;
  onQuantity: (dishId: string, quantity: number) => void;
  onClear: () => void;
  onPreview: () => void;
}

/** Sticky cart: item list with steppers stays; full total before confirming. */
export function CartPanel({
  cart,
  budget,
  claspClosed,
  busy,
  onQuantity,
  onClear,
  onPreview,
}: CartPanelProps) {
  const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);
  return (
    <section className="cart-panel" aria-label="Your cart">
      <div className="cart-head">
        <Tiffin dishCount={cart.items.length} claspClosed={claspClosed} />
        <div>
          <h2 className="cart-title">
            <ReceiptText size={20} aria-hidden="true" /> Your cart
            {itemCount > 0 && (
              <span key={itemCount} className="cart-badge">
                {itemCount}
              </span>
            )}
          </h2>
          <p className="muted">
            {cart.restaurant_name ? `From ${cart.restaurant_name}` : "Add a dish and it lands in the tiffin."}
          </p>
        </div>
      </div>

      {cart.items.length === 0 ? (
        <div className="empty-note cart-empty">
          <ShoppingBag size={30} strokeWidth={1.8} aria-hidden="true" />
          <p>Your cart is empty. Browse a menu, or ask Genie for a dish by name.</p>
        </div>
      ) : (
        <>
          <ul className="cart-items">
            {cart.items.map((item) => (
              <li key={item.dish_id}>
                <FoodArt name={item.name} imageUrl={item.image_url} seed={item.dish_id} variant="thumb" />
                <span className="cart-item-name">{item.name}</span>
                <Stepper
                  quantity={item.quantity}
                  label={item.name}
                  disabled={busy}
                  onChange={(q) => onQuantity(item.dish_id, q)}
                />
                <span className="price">{rupees(item.line_total)}</span>
              </li>
            ))}
          </ul>
          <dl className="totals">
            <div>
              <dt>Subtotal</dt>
              <dd className="price">{rupees(cart.subtotal)}</dd>
            </div>
            <div>
              <dt>Delivery fee{cart.delivery_fee === 0 ? " (free over ₹499)" : ""}</dt>
              <dd className="price">{cart.delivery_fee === 0 ? "Free" : rupees(cart.delivery_fee)}</dd>
            </div>
            <div>
              <dt>Tax (5%)</dt>
              <dd className="price">{rupees(cart.tax)}</dd>
            </div>
            <div className="totals-grand">
              <dt>Total to pay</dt>
              <dd className="price">{rupees(cart.total)}</dd>
            </div>
          </dl>
          {cart.total > budget && (
            <p className="budget-note" role="note">
              This total is above your budget of {rupees(budget)}. Genie will ask you to acknowledge that
              before ordering.
            </p>
          )}
          {cart.total > 2000 && (
            <p className="budget-note" role="note">
              Orders above ₹2,000 need a second, separate confirmation.
            </p>
          )}
          <button type="button" className="primary-btn" disabled={busy} onClick={onPreview}>
            Preview order · {rupees(cart.total)}
          </button>
          <p className="muted small cart-assurance">
            <ShieldCheck size={15} aria-hidden="true" /> {itemCount} item{itemCount === 1 ? "" : "s"}. Nothing
            is ordered until you preview and reply yes.
          </p>
          <button type="button" className="text-btn" disabled={busy} onClick={onClear}>
            <Trash2 size={15} aria-hidden="true" /> Clear cart
          </button>
        </>
      )}
    </section>
  );
}
