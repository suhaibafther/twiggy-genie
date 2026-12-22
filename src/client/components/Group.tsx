import { Minus, Plus, Search, SearchX, ShoppingBag, TriangleAlert, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  addGroupItem,
  createGroup,
  type GroupPreview,
  getGroup,
  joinGroup,
  placeGroup,
  previewGroup,
  reopenGroup,
  searchDishes,
  setGroupQuantity,
} from "../api";
import type { Diet, DishSearchResult, GroupView } from "../types";
import { ALLERGENS, DIET_LABELS, rupees } from "../types";
import { FoodArt } from "./FoodArt";

/**
 * Shared-link group order (Phase 5). Host creates a group and shares
 * the link; guests join with name + diet + allergens. Every dish is
 * checked server-side against each member. Only the host sees
 * preview/place controls, and placing still needs an explicit yes
 * (twice above ₹2,000 / over budget), like solo ordering.
 */
export function Group({
  token,
  initialCode,
  onPlaced,
}: {
  token: string;
  initialCode: string | null;
  onPlaced: (orderId: string) => void;
}) {
  const [group, setGroup] = useState<GroupView | null>(null);
  const [codeInput, setCodeInput] = useState(initialCode ?? "");
  const [memberId, setMemberId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [joinName, setJoinName] = useState("");
  const [joinDiet, setJoinDiet] = useState<Diet>("veg");
  const [joinAllergens, setJoinAllergens] = useState<string[]>([]);
  const [dishQuery, setDishQuery] = useState("");
  const [dishResults, setDishResults] = useState<DishSearchResult[]>([]);
  const [dishSearched, setDishSearched] = useState(false);
  const [preview, setPreview] = useState<GroupPreview["preview"] | null>(null);
  const [secondYes, setSecondYes] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(
    async (code: string) => {
      setError(null);
      try {
        const view = await getGroup(token, code);
        setGroup(view);
        setMemberId(localStorage.getItem(`twg_group_member_${view.code}`));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load that group.");
      }
    },
    [token],
  );

  useEffect(() => {
    if (initialCode) void load(initialCode);
  }, [initialCode, load]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Nothing was ordered.");
    } finally {
      setBusy(false);
    }
  };

  const isHost = Boolean(group?.you_are_host);
  const isMember = isHost || Boolean(memberId);
  const shareLink = group ? `${window.location.origin}${window.location.pathname}?group=${group.code}` : "";

  return (
    <div className="screen">
      <h1>Group order</h1>
      <p className="hero-sub">
        One shared cart, checked against everyone's diet and allergens. The host shares a link, guests join
        with their diet and allergens, and only the host can preview and place the order.
      </p>

      {error && (
        <div className="notice" role="alert">
          <p>
            <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" /> {error}
          </p>
          <button type="button" className="text-btn" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {!group && (
        <div className="state-box">
          <p>Start a group as host, or open one from a shared link or code.</p>
          <div className="state-actions">
            <button
              type="button"
              className="primary-btn"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  setGroup(await createGroup(token));
                  setMemberId(null);
                })
              }
            >
              Create group order
            </button>
          </div>
          <form
            className="search-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (codeInput.trim()) void load(codeInput.trim().toUpperCase());
            }}
          >
            <label className="sr-only" htmlFor="group-code">
              Group code
            </label>
            <input
              id="group-code"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Group code, e.g. K7PX2Q"
              autoComplete="off"
            />
            <button type="submit" className="secondary-btn">
              Open group
            </button>
          </form>
        </div>
      )}

      {group && (
        <>
          <section className="memory-box" aria-label="Group members">
            <h2>
              Group {group.code} · {group.status}
            </h2>
            <p className="muted small">
              Share this link: <code>{shareLink}</code>{" "}
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(shareLink).then(() => setCopied(true));
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </button>
            </p>
            <ul className="cart-items">
              {group.members.map((m) => (
                <li key={m.id}>
                  <span className="cart-item-name">
                    {m.name}
                    {m.is_host ? " (host)" : ""}
                  </span>
                  <span className="muted small">
                    {DIET_LABELS[m.diet]}
                    {m.allergens.length > 0 ? ` · no ${m.allergens.join(", ").replaceAll("_", " ")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className="text-btn" onClick={() => void load(group.code)}>
              Refresh group
            </button>
          </section>

          {!isMember && group.status === "open" && (
            <form
              className="profile-form"
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  const joined = await joinGroup(group.code, {
                    name: joinName,
                    diet: joinDiet,
                    allergens: joinAllergens,
                  });
                  localStorage.setItem(`twg_group_member_${group.code}`, joined.member_id);
                  setMemberId(joined.member_id);
                  setGroup(joined.group);
                });
              }}
            >
              <h2 className="icon-title">
                <UserPlus size={20} strokeWidth={1.75} aria-hidden="true" /> Join this group
              </h2>
              <label>
                Your name
                <input value={joinName} onChange={(e) => setJoinName(e.target.value)} required />
              </label>
              <fieldset>
                <legend>Your diet</legend>
                <div className="radio-row">
                  {(Object.keys(DIET_LABELS) as Diet[]).map((diet) => (
                    <label key={diet} className="check-label">
                      <input
                        type="radio"
                        name="join-diet"
                        checked={joinDiet === diet}
                        onChange={() => setJoinDiet(diet)}
                      />
                      {DIET_LABELS[diet]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>Allergens to block for you</legend>
                <div className="check-grid">
                  {ALLERGENS.map((allergen) => (
                    <label key={allergen} className="check-label">
                      <input
                        type="checkbox"
                        checked={joinAllergens.includes(allergen)}
                        onChange={(e) =>
                          setJoinAllergens((a) =>
                            e.target.checked ? [...a, allergen] : a.filter((x) => x !== allergen),
                          )
                        }
                      />
                      {allergen.replaceAll("_", " ")}
                    </label>
                  ))}
                </div>
              </fieldset>
              <button
                type="submit"
                className="primary-btn"
                disabled={busy || !joinName.trim()}
                title={!joinName.trim() ? "Enter your name to join" : undefined}
              >
                <UserPlus size={20} strokeWidth={1.75} aria-hidden="true" /> Join group
              </button>
              {!joinName.trim() && <p className="btn-hint">Enter your name above to join.</p>}
            </form>
          )}

          <section className="memory-box" aria-label="Shared cart">
            <h2 className="icon-title">
              <ShoppingBag size={24} strokeWidth={1.75} aria-hidden="true" /> Shared cart
              {group.restaurant_name ? ` · ${group.restaurant_name}` : ""}
            </h2>
            {group.items.length === 0 ? (
              <div className="empty-note cart-empty">
                <ShoppingBag size={30} strokeWidth={1.75} aria-hidden="true" />
                <p>Nothing added yet. Search a dish below and it lands in the shared cart.</p>
              </div>
            ) : (
              <ul className="cart-items">
                {group.items.map((item) => (
                  <li key={item.dish_id}>
                    <FoodArt name={item.name} seed={item.dish_id} variant="thumb" />
                    <span className="cart-item-name">
                      {item.name} <span className="muted small">(added by {item.added_by})</span>
                    </span>
                    <span className="stepper">
                      <button
                        type="button"
                        aria-label={`Remove one ${item.name}`}
                        disabled={busy || group.status !== "open" || !isMember}
                        title={
                          group.status !== "open"
                            ? "This group order is closed"
                            : !isMember
                              ? "Join the group to change quantities"
                              : undefined
                        }
                        onClick={() =>
                          void act(async () =>
                            setGroup(
                              await setGroupQuantity(
                                isHost ? token : null,
                                group.code,
                                memberId,
                                item.dish_id,
                                item.quantity - 1,
                              ),
                            ),
                          )
                        }
                      >
                        <Minus size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <span className="stepper-qty">{item.quantity}</span>
                      <button
                        type="button"
                        aria-label={`Add one more ${item.name}`}
                        disabled={busy || group.status !== "open" || !isMember}
                        title={
                          group.status !== "open"
                            ? "This group order is closed"
                            : !isMember
                              ? "Join the group to change quantities"
                              : undefined
                        }
                        onClick={() =>
                          void act(async () =>
                            setGroup(
                              await setGroupQuantity(
                                isHost ? token : null,
                                group.code,
                                memberId,
                                item.dish_id,
                                item.quantity + 1,
                              ),
                            ),
                          )
                        }
                      >
                        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </span>
                    <span className="price">{rupees(item.line_total)}</span>
                  </li>
                ))}
              </ul>
            )}
            <dl className="totals">
              <div>
                <dt>Subtotal</dt>
                <dd className="price">{rupees(group.subtotal)}</dd>
              </div>
              <div>
                <dt>Delivery fee</dt>
                <dd className="price">{group.delivery_fee === 0 ? "Free" : rupees(group.delivery_fee)}</dd>
              </div>
              <div>
                <dt>Tax (5%)</dt>
                <dd className="price">{rupees(group.tax)}</dd>
              </div>
              <div className="totals-grand">
                <dt>Total</dt>
                <dd className="price">{rupees(group.total)}</dd>
              </div>
            </dl>

            {group.status === "placed" ? (
              <p role="status">
                <strong>Group order placed: {group.order_id}.</strong> The host can track it live.
              </p>
            ) : !isHost ? (
              <p className="muted small">
                Only the host can preview, confirm and place this order. You can add dishes while it is open.
              </p>
            ) : preview ? (
              <div role="status">
                <p>
                  Preview from {preview.restaurant_name}: total <strong>{rupees(preview.total)}</strong>{" "}
                  including fees and tax. The group is locked while you decide.
                  {(preview.needs_high_value_confirm || preview.needs_budget_ack) &&
                    " This is above a limit, so you will confirm twice."}
                </p>
                {secondYes ? <p>Just to be sure — place this {rupees(preview.total)} group order?</p> : null}
                <div className="state-actions">
                  <button
                    type="button"
                    className="primary-btn"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const needsSecond = preview.needs_high_value_confirm || preview.needs_budget_ack;
                        if (needsSecond && !secondYes) {
                          setSecondYes(true);
                          return;
                        }
                        const placed = await placeGroup(token, group.code, preview.confirmation_id, {
                          confirmHighValue: preview.needs_high_value_confirm,
                          acknowledgeBudget: preview.needs_budget_ack,
                        });
                        setGroup(placed.group);
                        setPreview(null);
                        setSecondYes(false);
                        onPlaced(placed.order.id);
                      })
                    }
                  >
                    {secondYes ? "Yes, place it" : "Yes, place the group order"}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        setGroup(await reopenGroup(token, group.code));
                        setPreview(null);
                        setSecondYes(false);
                      })
                    }
                  >
                    Not yet — reopen group
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="muted small">
                  Previewing loads the group cart into your own cart (replacing it) and locks the group.
                </p>
                <button
                  type="button"
                  className="primary-btn"
                  disabled={busy || group.items.length === 0}
                  title={group.items.length === 0 ? "Add a dish first" : undefined}
                  onClick={() =>
                    void act(async () => {
                      const result = await previewGroup(token, group.code);
                      setGroup(result.group);
                      setPreview(result.preview);
                    })
                  }
                >
                  Preview group order
                </button>
                {group.items.length === 0 && <p className="btn-hint">Add a dish to the shared cart first.</p>}
              </>
            )}
          </section>

          {isMember && group.status === "open" && (
            <section aria-label="Add dishes to the group">
              <h2>Add a dish</h2>
              <p className="muted small">
                Every dish is checked against each member's diet and allergens before it is added.
              </p>
              <form
                className="search-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    setDishResults(await searchDishes(token, dishQuery));
                    setDishSearched(true);
                  });
                }}
              >
                <label className="sr-only" htmlFor="group-dish-search">
                  Search dishes
                </label>
                <input
                  id="group-dish-search"
                  value={dishQuery}
                  onChange={(e) => setDishQuery(e.target.value)}
                  placeholder="e.g. masala dosa"
                  autoComplete="off"
                />
                <button type="submit" className="secondary-btn">
                  <Search size={20} strokeWidth={1.75} aria-hidden="true" /> Search
                </button>
              </form>
              {dishSearched && dishResults.length === 0 && (
                <div className="empty-note cart-empty" role="status">
                  <SearchX size={30} strokeWidth={1.75} aria-hidden="true" />
                  <p>No dishes match that search. Try a shorter name, like dosa or biryani.</p>
                </div>
              )}
              <ul className="cart-items">
                {dishResults.map((dish) => (
                  <li key={dish.dish_id}>
                    <FoodArt
                      name={dish.name}
                      category={dish.category}
                      imageUrl={dish.image_url}
                      seed={dish.dish_id}
                      variant="thumb"
                    />
                    <span className="cart-item-name">
                      {dish.name}{" "}
                      <span className="muted small">
                        {dish.restaurant_name} · {rupees(dish.price)}
                        {dish.allergens.length > 0
                          ? ` · contains ${dish.allergens.join(", ").replaceAll("_", " ")}`
                          : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="secondary-btn"
                      disabled={busy}
                      onClick={() =>
                        void act(async () =>
                          setGroup(
                            await addGroupItem(isHost ? token : null, group.code, memberId, dish.dish_id),
                          ),
                        )
                      }
                    >
                      <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Add
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
