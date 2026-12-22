import { Heart, Leaf, Save, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { clearMemory, getMemory } from "../api";
import type { Diet, PreferenceMemory, Profile as ProfileData } from "../types";
import { ALLERGENS, CITIES, DIET_LABELS, rupees } from "../types";

export function Profile({
  token,
  profile,
  saving,
  onSave,
}: {
  token: string;
  profile: ProfileData;
  saving: boolean;
  onSave: (profile: ProfileData) => void;
}) {
  const [draft, setDraft] = useState<ProfileData>(profile);
  const [memory, setMemory] = useState<PreferenceMemory | null>(null);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    getMemory(token)
      .then(setMemory)
      .catch(() => setMemoryError("Could not load your preference memory."));
  }, [token]);
  const toggleAllergen = (allergen: string, checked: boolean) =>
    setDraft((d) => ({
      ...d,
      allergens: checked ? [...d.allergens, allergen] : d.allergens.filter((a) => a !== allergen),
    }));

  return (
    <div className="screen">
      <h1>Your profile, diet and allergies</h1>
      <p className="hero-sub">
        We check these on every menu, cart and order. That holds here, in Genie chat, and when your AI
        assistant orders for you.
      </p>
      <form
        className="profile-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(draft);
        }}
      >
        <label>
          Name
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            autoComplete="name"
          />
        </label>
        <label>
          City
          <select value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })}>
            {CITIES.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
            {!CITIES.includes(draft.city as (typeof CITIES)[number]) && (
              <option value={draft.city}>{draft.city}</option>
            )}
          </select>
        </label>
        <label>
          Delivery address
          <input
            value={draft.address}
            onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            autoComplete="street-address"
            placeholder={`Home, ${draft.city}`}
          />
        </label>
        <fieldset>
          <legend>
            <Leaf size={16} strokeWidth={1.75} aria-hidden="true" /> Diet
          </legend>
          <div className="radio-row">
            {(Object.keys(DIET_LABELS) as Diet[]).map((diet) => (
              <label key={diet} className="check-label">
                <input
                  type="radio"
                  name="diet"
                  value={diet}
                  checked={draft.diet === diet}
                  onChange={() => setDraft({ ...draft, diet })}
                />
                {DIET_LABELS[diet]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>
            <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" /> Allergens to block
          </legend>
          <div className="check-grid">
            {ALLERGENS.map((allergen) => (
              <label key={allergen} className="check-label">
                <input
                  type="checkbox"
                  checked={draft.allergens.includes(allergen)}
                  onChange={(e) => toggleAllergen(allergen, e.target.checked)}
                />
                {allergen.replaceAll("_", " ")}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          <span className="field-label">
            <Wallet size={16} strokeWidth={1.75} aria-hidden="true" /> Default budget (₹)
          </span>
          <input
            type="number"
            min={1}
            step={50}
            value={draft.budget}
            onChange={(e) => setDraft({ ...draft, budget: Number(e.target.value) || 0 })}
            inputMode="numeric"
          />
          <span className="muted small">
            Orders above {rupees(draft.budget || 0)} need your acknowledgement. Orders above ₹2,000 always
            need a second confirmation.
          </span>
        </label>
        <button
          type="submit"
          className="primary-btn"
          disabled={saving || draft.budget <= 0}
          title={draft.budget <= 0 ? "Budget must be above ₹0" : undefined}
        >
          <Save size={20} strokeWidth={1.75} aria-hidden="true" /> {saving ? "Saving…" : "Save profile"}
        </button>
        {draft.budget <= 0 && <p className="btn-hint">Enter a budget above ₹0 to save.</p>}
        <p className="muted small">
          Saving a stricter profile never silently edits your cart. If something in it is now blocked, preview
          will say so and nothing will be ordered.
        </p>
      </form>

      <section className="memory-box" aria-label="Preference memory">
        <h2 className="icon-title">
          <Heart size={20} strokeWidth={1.75} aria-hidden="true" /> What Genie remembers
        </h2>
        <p className="muted small">
          Favourites are learned from your past orders. Say “my usual” in chat and Genie adds your top dish —
          re-checked against your current diet and allergens first.
        </p>
        {memoryError ? (
          <p role="alert">{memoryError}</p>
        ) : memory === null ? (
          <p role="status">Loading…</p>
        ) : memory.favourite_dishes.length === 0 ? (
          <p>No favourites yet. After your first order, the dishes you love will show up here.</p>
        ) : (
          <>
            <ul className="cart-items">
              {memory.favourite_dishes.map((d) => (
                <li key={d.dish_id}>
                  <span className="cart-item-name">{d.name}</span>
                  <span className="muted small">
                    ordered {d.times_ordered} time{d.times_ordered === 1 ? "" : "s"} · ×{d.quantity} total
                  </span>
                </li>
              ))}
            </ul>
            {memory.favourite_cuisines.length > 0 && (
              <p className="muted small">
                Favourite cuisines: {memory.favourite_cuisines.map((c) => c.cuisine).join(", ")}.
              </p>
            )}
          </>
        )}
        {memory &&
          memory.favourite_dishes.length > 0 &&
          (confirmClear ? (
            <p>
              Forget these favourites? Your past orders stay exactly as they are.{" "}
              <button
                type="button"
                className="danger-btn"
                onClick={() => {
                  clearMemory(token)
                    .then((m) => {
                      setMemory(m);
                      setConfirmClear(false);
                    })
                    .catch(() => setMemoryError("Could not clear memory. Nothing was changed."));
                }}
              >
                Yes, forget them
              </button>{" "}
              <button type="button" className="text-btn" onClick={() => setConfirmClear(false)}>
                Keep them
              </button>
            </p>
          ) : (
            <button type="button" className="secondary-btn" onClick={() => setConfirmClear(true)}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" /> Clear preference memory
            </button>
          ))}
      </section>
    </div>
  );
}
