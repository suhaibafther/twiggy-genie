import { ReceiptText, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import type { Cart } from "../types";
import { rupees } from "../types";
import { Stepper } from "./bits";
import { FoodArt } from "./FoodArt";
import { TiffinArt } from "./Tiffin";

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
        <TiffinArt
          count={itemCount}
          width={84}
          claspClosed={claspClosed}
          ariaLabel={
            itemCount === 0 ? "Empty tiffin" : `Tiffin with ${itemCount} item${itemCount === 1 ? "" : "s"}`
          }
        />
        <div>
          <h2 className="cart-title">
            <ReceiptText size={24} strokeWidth={1.75} aria-hidden="true" /> Your cart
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
          <ShoppingBag size={30} strokeWidth={1.75} aria-hidden="true" />
          <p>Nothing in your tiffin yet. Pick a dish from a menu, or ask Genie for one by name.</p>
        </div>
      ) : (
        <>
          <ul className="cart-items">
            {cart.items.map((item) => (
              <li key={item.dish_id}>
                <FoodArt
                  name={item.name}
                  category={item.category}
                  imageUrl={item.image_url}
                  seed={item.dish_id}
                  variant="thumb"
                />
                <span className="cart-item-name">
                  {item.name}
                  <span className="cart-item-variant muted small">
                    {[
                      item.variant_label,
                      item.category,
                      item.restaurant_name,
                      `${rupees(item.unit_price)} each`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Stepper
                  quantity={item.quantity}
                  label={item.name}
                  disabled={busy}
                  disabledReason="Updating your cart…"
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
          <button
            type="button"
            className="primary-btn"
            disabled={busy}
            title={busy ? "Updating your cart…" : undefined}
            onClick={onPreview}
          >
            Preview order · {rupees(cart.total)}
          </button>
          <p className="muted small cart-assurance">
            <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" /> {itemCount} item
            {itemCount === 1 ? "" : "s"}.{" "}
            {claspClosed
              ? "Preview sealed. Nothing is ordered until you say yes."
              : "Nothing is ordered until you say yes."}
          </p>
          <button
            type="button"
            className="text-btn"
            disabled={busy}
            title={busy ? "Updating your cart…" : undefined}
            onClick={onClear}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" /> Clear cart
          </button>
        </>
      )}
    </section>
  );
}
