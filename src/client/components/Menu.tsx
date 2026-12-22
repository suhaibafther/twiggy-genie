import { ArrowLeft, Ban, Bike, Clock3, MapPin, ShieldAlert, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getMenu } from "../api";
import type { Cart, Menu as MenuData, Profile } from "../types";
import { rupees } from "../types";
import { DietMark, StarRating, Stepper } from "./bits";
import { FoodArt } from "./FoodArt";

export function Menu({
  token,
  profile,
  restaurantId,
  cart,
  busy,
  onBack,
  onAdd,
  onQuantity,
}: {
  token: string;
  profile: Profile;
  restaurantId: string;
  cart: Cart;
  busy: boolean;
  onBack: () => void;
  onAdd: (dishId: string) => void;
  onQuantity: (dishId: string, quantity: number) => void;
}) {
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload/profile intentionally refetch menu
  useEffect(() => {
    let cancelled = false;
    setMenu(null);
    setError(null);
    getMenu(token, restaurantId)
      .then((m) => {
        if (!cancelled) setMenu(m);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this menu.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, restaurantId, reloadKey, profile]);

  const categories = useMemo(() => {
    const groups = new Map<string, MenuData["dishes"]>();
    for (const dish of menu?.dishes ?? []) {
      const list = groups.get(dish.category) ?? [];
      list.push(dish);
      groups.set(dish.category, list);
    }
    return [...groups.entries()];
  }, [menu]);

  const quantityOf = (dishId: string) => cart.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;

  return (
    <div className="screen">
      <button type="button" className="text-btn back-btn" onClick={onBack}>
        <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" /> Back to all restaurants
      </button>
      {error ? (
        <div className="state-box" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        </div>
      ) : menu === null ? (
        <div role="status" aria-busy="true" aria-label="Loading menu">
          <div className="skeleton-row tall" />
          <div className="skeleton-row" />
          <div className="skeleton-row" />
        </div>
      ) : (
        <>
          <header className="menu-head">
            <FoodArt
              name={menu.name}
              cuisines={menu.cuisines}
              imageUrl={menu.image_url}
              seed={menu.restaurant_id}
              variant="card"
            />
            <div>
              <h1>{menu.name}</h1>
              <p className="cuisine-tags">
                {menu.cuisines.map((c) => (
                  <span key={c} className="cuisine-tag">
                    {c}
                  </span>
                ))}
              </p>
              <p className="restaurant-meta">
                <StarRating rating={menu.rating} />
                <span className="meta-item">
                  <Clock3 size={16} strokeWidth={1.75} aria-hidden="true" /> {menu.eta_minutes} min
                </span>
                <span className="price">{rupees(menu.price_for_two)} for two</span>
                <span className="meta-item">
                  <MapPin size={16} strokeWidth={1.75} aria-hidden="true" /> {menu.distance_km} km
                </span>
                <span className="meta-item">
                  <Bike size={16} strokeWidth={1.75} aria-hidden="true" /> Free delivery over ₹499
                </span>
              </p>
              <p className="muted small">Delivering to {profile.address}</p>
              {!menu.is_open && (
                <p className="closed-note" role="note">
                  <Ban size={16} strokeWidth={1.75} aria-hidden="true" /> Closed right now, so no orders just
                  yet. The menu is still here to read.
                </p>
              )}
            </div>
          </header>

          <nav className="category-bar" aria-label="Menu categories">
            {categories.map(([category]) => (
              <a key={category} href={`#cat-${category.replaceAll(" ", "-")}`}>
                {category}
              </a>
            ))}
          </nav>

          {categories.length === 0 ? (
            <div className="state-box empty-state">
              <UtensilsCrossed size={34} strokeWidth={1.75} aria-hidden="true" />
              <p>This menu is empty right now. Try another restaurant, or ask Genie what is open.</p>
              <button type="button" className="secondary-btn" onClick={onBack}>
                Back to all restaurants
              </button>
            </div>
          ) : (
            categories.map(([category, dishes]) => (
              <section key={category} id={`cat-${category.replaceAll(" ", "-")}`} className="menu-category">
                <h2>{category}</h2>
                <ul className="dish-list">
                  {dishes.map((dish) => (
                    <li key={dish.dish_id} className={dish.blocked ? "dish-row blocked" : "dish-row"}>
                      <FoodArt
                        name={dish.name}
                        category={[dish.category, ...menu.cuisines]}
                        imageUrl={dish.image_url}
                        seed={dish.dish_id}
                        variant="row"
                      />
                      <div className="dish-main">
                        <p className="dish-name">
                          <DietMark diet={dish.diet} /> {dish.name}
                        </p>
                        <p className="price">{rupees(dish.price)}</p>
                        {(dish.variant_label || dish.prep_minutes || dish.rating) && (
                          <p className="muted small">
                            {[dish.variant_label, dish.spice_level ? `spice ${dish.spice_level}/5` : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        <p className="muted small">
                          {dish.allergens.length > 0
                            ? `Contains: ${dish.allergens.join(", ").replaceAll("_", " ")}`
                            : "No listed allergens"}
                        </p>
                        {dish.blocked && (
                          <p className="block-note">
                            <ShieldAlert size={16} strokeWidth={1.75} aria-hidden="true" />{" "}
                            <strong>Blocked for you:</strong> {dish.block_reason}
                          </p>
                        )}
                      </div>
                      {dish.blocked ? (
                        <span className="blocked-tag">
                          <Ban size={16} strokeWidth={1.75} aria-hidden="true" /> Blocked
                        </span>
                      ) : (
                        <Stepper
                          quantity={quantityOf(dish.dish_id)}
                          label={dish.name}
                          disabled={busy || !menu.is_open}
                          disabledReason={!menu.is_open ? "This restaurant is closed" : "Updating your cart…"}
                          onChange={(q) => {
                            if (quantityOf(dish.dish_id) === 0 && q === 1) onAdd(dish.dish_id);
                            else onQuantity(dish.dish_id, q);
                          }}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}
