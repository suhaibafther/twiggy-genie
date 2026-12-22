import {
  Ban,
  Bike,
  Check,
  Clock3,
  MapPin,
  Plus,
  Search,
  SearchX,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { getSuggestions, type RestaurantFilters, searchRestaurants } from "../api";
import type { Profile, Restaurant, Suggestions } from "../types";
import { rupees } from "../types";
import { StarRating } from "./bits";
import { FoodArt } from "./FoodArt";
import { GenieArt } from "./Genie";
import { TiffinArt } from "./Tiffin";

const CUISINES = ["South Indian", "North Indian", "Biryani", "Chinese", "Italian", "Continental", "Seafood"];

interface Chip {
  key: keyof RestaurantFilters;
  label: string;
}

function chipsFor(filters: RestaurantFilters): Chip[] {
  const chips: Chip[] = [];
  if (filters.cuisine) chips.push({ key: "cuisine", label: filters.cuisine });
  if (filters.vegOnly) chips.push({ key: "vegOnly", label: "Veg options" });
  if (filters.maxPriceForTwo)
    chips.push({ key: "maxPriceForTwo", label: `Up to ${rupees(filters.maxPriceForTwo)} for two` });
  if (filters.minRating) chips.push({ key: "minRating", label: `Rated ${filters.minRating}+` });
  return chips;
}

const DIET_WORDS: Record<Profile["diet"], string> = {
  jain: "Jain",
  veg: "Veg",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

function allergenWord(allergen: string): string {
  return allergen.replaceAll("_", " ");
}

/** Personal opening line (creative task 0): built only from data the
 *  visitor already gave — profile city/diet/allergens — plus the local
 *  time of day. No weather call, no new permission. Plain fallback
 *  when the profile has nothing personal in it yet. */
function openingLine(profile: Profile, now: Date): string {
  const hour = now.getHours();
  const greeting =
    hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  if (!profile.city || !profile.diet) {
    return "Here is what is ready near you. Set your diet and allergies in your profile and Genie will check every dish.";
  }
  const seals = [
    DIET_WORDS[profile.diet].toLowerCase(),
    ...profile.allergens.map((a) => `no ${allergenWord(a)}`),
  ];
  const sealText = seals.join(", ");
  return `${greeting}, ${profile.city}. ${sealText.charAt(0).toUpperCase()}${sealText.slice(1)}, here is what is ready near you.`;
}

/** Plain guarantee under the heading (creative task 5), replacing the
 *  "Guardrail-checked ordering" eyebrow: the benefit in sentence
 *  case, built from the visitor's own diet and allergies. */
function guaranteeLine(profile: Profile): string {
  const diet = DIET_WORDS[profile.diet].toLowerCase();
  if (profile.allergens.length === 0) {
    return `Your ${diet} diet is checked before anything goes in your cart.`;
  }
  const names = profile.allergens.map(allergenWord);
  const list =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const noun = names.length === 1 ? "allergy" : "allergies";
  return `Your ${diet} diet and ${list} ${noun} are checked before anything goes in your cart.`;
}

/** Hero tiffin (creative tasks 0 + 2): one large steel tiffin beside
 *  the heading. The visitor's diet and allergies sit as seal labels
 *  under it, so the safety promise is the first thing seen; tapping a
 *  seal explains the check in plain words. Tiers mirror the cart: one
 *  tier per item, same shared SVG as the cart header (task 7), up to
 *  four, then a "+N more" label. The whole tiffin animates in once (320ms, transform/opacity); a newly added tier
 *  drops in the same way. Reduced motion shows the final state. After
 *  the first dish is added this session a "checked" seal appears. */
function SealedTiffin({
  profile,
  sealChecked,
  cartCount,
}: {
  profile: Profile;
  sealChecked: boolean;
  cartCount: number;
}) {
  const [explained, setExplained] = useState(false);
  const seals = [
    DIET_WORDS[profile.diet].toLowerCase(),
    ...profile.allergens.map((a) => `no ${allergenWord(a)}`),
  ];
  const tiers = Math.min(cartCount, 4);
  const extra = cartCount - tiers;
  const cartWords =
    cartCount === 0
      ? "Cart is empty."
      : `Cart has ${cartCount} item${cartCount === 1 ? "" : "s"} in ${tiers} tier${tiers === 1 ? "" : "s"}${extra > 0 ? `, plus ${extra} more` : ""}.`;
  return (
    <div className="sealed-tiffin">
      {/* Original genie mascot rising from the tiffin (creative
          extra), decorative: the tiffin label below names him. */}
      <GenieArt />
      <TiffinArt
        count={cartCount}
        width={216}
        className="sealed-tiffin-art hero-tiffin-in"
        ariaLabel={`Genie rising from a steel tiffin sealed for ${seals.join(", ")}. ${cartWords}${sealChecked ? " First dish checked and added." : ""}`}
      />
      <div className="seal-row">
        {seals.map((seal) => (
          <button
            key={seal}
            type="button"
            className="seal-label"
            aria-expanded={explained}
            aria-label={`Seal: ${seal}. What this check does`}
            onClick={() => setExplained((open) => !open)}
          >
            <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" /> {seal}
          </button>
        ))}
        {sealChecked && (
          <span className="seal-label seal-checked" role="status">
            <Check size={16} strokeWidth={1.75} aria-hidden="true" /> checked
          </span>
        )}
      </div>
      {explained && (
        <p className="seal-explain">
          Every dish is checked against {seals.join(", ")} before it can enter your cart. A dish that breaks
          the seal is blocked, with the reason shown. That holds even if an AI assistant asks for it.
        </p>
      )}
    </div>
  );
}

export function Home({
  token,
  profile,
  sealChecked,
  cartCount,
  onOpenMenu,
  onAskGenie,
  onAddDish,
}: {
  token: string;
  profile: Profile;
  sealChecked: boolean;
  cartCount: number;
  onOpenMenu: (restaurantId: string) => void;
  onAskGenie: () => void;
  onAddDish: (dishId: string) => void;
}) {
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);

  useEffect(() => {
    let cancelled = false;
    getSuggestions(token)
      .then((s) => {
        if (!cancelled) setSuggestions(s);
      })
      .catch(() => undefined); // Suggestions are a bonus; home works without them.
    return () => {
      cancelled = true;
    };
  }, [token]);
  const [filters, setFilters] = useState<RestaurantFilters>({});
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey/profile.city intentionally retrigger search
  useEffect(() => {
    let cancelled = false;
    setResults(null);
    setError(null);
    const timer = setTimeout(() => {
      searchRestaurants(token, { ...filters, query: query.trim() || undefined })
        .then((r) => {
          if (!cancelled) setResults(r);
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not load restaurants.");
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, filters, query, reloadKey, profile.city]);

  const chips = chipsFor(filters);
  const removeChip = (key: keyof RestaurantFilters) => setFilters((f) => ({ ...f, [key]: undefined }));

  return (
    <div className="screen">
      <div className="hero">
        <div className="hero-text">
          <h1 className="hero-title">Order food in {profile.city}, or ask Genie to.</h1>
          <p className="hero-guarantee">
            <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" /> {guaranteeLine(profile)}
          </p>
          <p className="hero-sub">{openingLine(profile, new Date())}</p>
        </div>
        <SealedTiffin profile={profile} sealChecked={sealChecked} cartCount={cartCount} />
      </div>

      <form
        className="search-row"
        onSubmit={(e) => {
          e.preventDefault();
          setReloadKey((k) => k + 1);
        }}
      >
        <label className="sr-only" htmlFor="search">
          Search restaurants or dishes
        </label>
        <span className="search-field">
          <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          <input
            id="search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search restaurants or dishes, e.g. dosa"
            autoComplete="off"
          />
        </span>
        <button type="submit" className="secondary-btn">
          <Search size={20} strokeWidth={1.75} aria-hidden="true" /> Search
        </button>
      </form>

      <fieldset className="filter-controls sticky-filters">
        <span className="filter-label" aria-hidden="true">
          <SlidersHorizontal size={20} strokeWidth={1.75} /> Filters
        </span>
        <legend className="sr-only">Filters</legend>
        <label>
          Cuisine
          <select
            value={filters.cuisine ?? ""}
            onChange={(e) => setFilters((f) => ({ ...f, cuisine: e.target.value || undefined }))}
          >
            <option value="">Any cuisine</option>
            {CUISINES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          Price for two
          <select
            value={filters.maxPriceForTwo ?? ""}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                maxPriceForTwo: e.target.value ? Number(e.target.value) : undefined,
              }))
            }
          >
            <option value="">Any price</option>
            <option value="500">Up to ₹500</option>
            <option value="800">Up to ₹800</option>
            <option value="1200">Up to ₹1,200</option>
          </select>
        </label>
        <label>
          Rating
          <select
            value={filters.minRating ?? ""}
            onChange={(e) =>
              setFilters((f) => ({ ...f, minRating: e.target.value ? Number(e.target.value) : undefined }))
            }
          >
            <option value="">Any rating</option>
            <option value="4">4.0 and up</option>
            <option value="4.5">4.5 and up</option>
          </select>
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={filters.vegOnly ?? false}
            onChange={(e) => setFilters((f) => ({ ...f, vegOnly: e.target.checked || undefined }))}
          />
          Veg options
        </label>
      </fieldset>

      {chips.length > 0 && (
        <ul className="chip-row" aria-label="Active filters">
          {chips.map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                className="chip"
                onClick={() => removeChip(chip.key)}
                aria-label={`Remove filter ${chip.label}`}
              >
                {chip.label} <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="text-btn" onClick={() => setFilters({})}>
              Clear all
            </button>
          </li>
        </ul>
      )}

      {suggestions && suggestions.dishes.length > 0 && (
        <section aria-label="Suggestions for this time of day">
          <h2 className="section-title">
            For {suggestions.bucket}
            {suggestions.weather ? ` · ${suggestions.weather.label} in ${profile.city}` : ""}
          </h2>
          <p className="muted small">
            Filtered by your {profile.diet} diet
            {profile.allergens.length > 0 ? `, ${profile.allergens.join(", ")} allergy` : ""} and budget.
            {!suggestions.weather && " Weather is unavailable right now, so these are time-only."}
          </p>
          <ul className="suggestion-list">
            {suggestions.dishes.map((dish) => (
              <li key={dish.dish_id} className="suggestion-row">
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
                  </span>
                </span>
                <button type="button" className="secondary-btn" onClick={() => onAddDish(dish.dish_id)}>
                  <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Add
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="section-title">Restaurants near you</h2>
      {error ? (
        <div className="state-box" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary-btn" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </button>
        </div>
      ) : results === null ? (
        <div role="status" aria-busy="true" aria-label="Loading restaurants">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="state-box empty-state">
          <SearchX size={34} strokeWidth={1.75} aria-hidden="true" />
          <p>No restaurants in {profile.city} match that. Try removing a filter, or ask Genie.</p>
          <div className="state-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setFilters({});
                setQuery("");
              }}
            >
              Clear search and filters
            </button>
            <button type="button" className="secondary-btn" onClick={onAskGenie}>
              Ask Genie
            </button>
          </div>
        </div>
      ) : (
        <ul className="restaurant-list">
          {results.map((r) => (
            <li key={r.restaurant_id} className={r.is_open ? "restaurant-row" : "restaurant-row closed"}>
              <FoodArt
                name={r.name}
                cuisines={r.cuisines}
                imageUrl={r.image_url}
                seed={r.restaurant_id}
                variant="card"
              />
              <div className="restaurant-main">
                <h3>{r.name}</h3>
                <p className="cuisine-tags">
                  {r.cuisines.map((c) => (
                    <span key={c} className="cuisine-tag">
                      {c}
                    </span>
                  ))}
                </p>
                <p className="restaurant-meta">
                  <StarRating rating={r.rating} />
                  <span className="meta-item">
                    <Clock3 size={16} strokeWidth={1.75} aria-hidden="true" /> {r.eta_minutes} min
                  </span>
                  <span className="price">{rupees(r.price_for_two)} for two</span>
                  <span className="meta-item">
                    <MapPin size={16} strokeWidth={1.75} aria-hidden="true" /> {r.distance_km} km
                  </span>
                  <span className="meta-item">
                    <Bike size={16} strokeWidth={1.75} aria-hidden="true" /> Free over ₹499
                  </span>
                </p>
                {!r.is_open && (
                  <p className="closed-note">
                    <Ban size={16} strokeWidth={1.75} aria-hidden="true" /> Closed right now, so no orders
                    just yet. You can still look at the menu.
                  </p>
                )}
              </div>
              <button
                type="button"
                className="secondary-btn menu-btn"
                onClick={() => onOpenMenu(r.restaurant_id)}
                aria-label={r.is_open ? `See menu of ${r.name}` : `View menu of ${r.name} (closed now)`}
              >
                {r.is_open ? "Menu" : "View menu"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
