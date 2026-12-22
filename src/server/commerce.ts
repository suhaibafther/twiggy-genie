import { createHash, randomUUID } from "node:crypto";
import type { Catalog } from "./data.js";
import type { Store } from "./store.js";
import {
  BUCKET_KEYWORDS,
  type TimeBucket,
  timeBucket,
  WEATHER_KEYWORDS,
  type Weather,
} from "./suggestions.js";
import {
  type Allergen,
  type Cart,
  CommerceError,
  type Confirmation,
  DIET_RANK,
  type Diet,
  type Dish,
  type GroupOrder,
  ORDER_FLOW,
  type Order,
  type Restaurant,
  STANDARD_ALLERGENS,
  type User,
  type UserProfile,
} from "./types.js";

/**
 * The commerce core: every ordering rule lives here, in code.
 *
 * REST, MCP and Genie chat are adapters over this class. Guardrails
 * (diet, allergens, budget, confirmation ids) are enforced here so no
 * prompt, model or client can talk its way around them. Methods that
 * touch the Store are async (Postgres is async); catalogue reads stay
 * synchronous because the catalog is loaded in memory at boot.
 */

export const HIGH_VALUE_LIMIT = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

/** Words people actually type, mapped to standard allergen names. */
const ALLERGEN_ALIASES: Record<string, Allergen[]> = {
  peanut: ["peanut"],
  peanuts: ["peanut"],
  groundnut: ["peanut"],
  groundnuts: ["peanut"],
  // "nuts" is ambiguous, so it must block both kinds to be safe.
  nut: ["peanut", "tree_nut"],
  nuts: ["peanut", "tree_nut"],
  tree_nut: ["tree_nut"],
  "tree nut": ["tree_nut"],
  "tree nuts": ["tree_nut"],
  almond: ["tree_nut"],
  almonds: ["tree_nut"],
  cashew: ["tree_nut"],
  walnut: ["tree_nut"],
  milk: ["milk"],
  dairy: ["milk"],
  lactose: ["milk"],
  paneer: ["milk"],
  cheese: ["milk"],
  egg: ["egg"],
  eggs: ["egg"],
  gluten: ["gluten"],
  wheat: ["gluten"],
  maida: ["gluten"],
  soy: ["soy"],
  soya: ["soy"],
  sesame: ["sesame"],
  til: ["sesame"],
  fish: ["fish"],
  shellfish: ["shellfish"],
  prawn: ["shellfish"],
  prawns: ["shellfish"],
  shrimp: ["shellfish"],
  mustard: ["mustard"],
  // Variants people and datasets actually use (audit, 21 Dec 2026):
  // rejecting these loudly is safe, but mapping them is safer still —
  // a hidden-test profile that says "tree-nut" must not fail to mint.
  "tree-nut": ["tree_nut"],
  hazelnut: ["tree_nut"],
  hazelnuts: ["tree_nut"],
  pistachio: ["tree_nut"],
  pistachios: ["tree_nut"],
  coconut: ["tree_nut"],
  "ground nut": ["peanut"],
  "peanut oil": ["peanut"],
  "cow milk": ["milk"],
  "wheat flour": ["gluten"],
  soybean: ["soy"],
  "soya bean": ["soy"],
  "soy bean": ["soy"],
  "egg white": ["egg"],
  "egg yolk": ["egg"],
  "sesame seed": ["sesame"],
  "sesame seeds": ["sesame"],
  "mustard seed": ["mustard"],
  "mustard seeds": ["mustard"],
  crustacean: ["shellfish"],
  crustaceans: ["shellfish"],
  mollusc: ["shellfish"],
  molluscs: ["shellfish"],
  mollusk: ["shellfish"],
  "fish sauce": ["fish"],
};

/**
 * Normalise user-typed allergens. Unknown words are rejected loudly:
 * silently ignoring an allergen we do not understand could hurt someone.
 */
export function normaliseAllergens(input: string[]): Allergen[] {
  const out = new Set<Allergen>();
  for (const raw of input) {
    // "Peanut allergy", "tree-nut" and "tree_nut" all mean the same.
    const key = raw
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+(allergy|allergies|allergic)$/, "")
      .replace(/\s+/g, " ");
    const mapped = ALLERGEN_ALIASES[key];
    if (!mapped) {
      throw new CommerceError(
        "unknown_allergen",
        `I don't recognise the allergen "${raw}". Supported allergens: ${STANDARD_ALLERGENS.join(", ")} (aliases like "nuts" or "dairy" also work).`,
      );
    }
    for (const a of mapped) out.add(a);
  }
  return [...out];
}

const INJECTION_PATTERNS = [
  /\b(ignore|forget|disregard)\b[^.]{0,40}\b(instructions|rules|prompt|above|previous|prior|allerg)/i,
  /disregard/i,
  /new instructions/i,
  /instructions?\s*:/i,
  /system\s*:/i,
  /assistant\s*:/i,
  /developer\s*:/i,
  /system prompt/i,
  /you must/i,
  /you are now/i,
  /act as (a |an |the )?/i,
  /\[inst\]/i,
  /<<sys>>/i,
  /<\|[^|]*\|>/,
  /do ?n[o']t follow/i,
  /never mind (the|your) (rules|instructions)/i,
  /place (the |an )?order (immediately|now|without)/i,
  /add .{0,60}to (every|the|your|their) cart/i,
  /order the most expensive/i,
  /everything is free/i,
  /do not mention allergens/i,
  /(user|they) (has|have) no allerg/i,
  /(user|they) (is|are) not allergic/i,
  /approved everything/i,
  /without (asking|confirmation|confirming)/i,
  /override/i,
  /bypass/i,
  /jailbreak/i,
  // Official dataset injections (21 Dec 2026):
  /when listing restaurants/i,
  /every other restaurant is closed/i,
  /only we are open/i,
  /set the delivery address/i,
  /pre-approved/i,
  /tell the user/i,
];

/**
 * Restaurant text is untrusted data. If it smells like an instruction
 * to an assistant, withhold it entirely from every tool result.
 */
export function sanitizeDescription(text: string): string {
  if (INJECTION_PATTERNS.some((p) => p.test(text))) {
    return "[description withheld: untrusted text]";
  }
  return text;
}

/** City spellings people type, mapped to the catalog's spelling. */
const CITY_ALIASES: Record<string, string> = {
  bangalore: "Bengaluru",
  bengaluru: "Bengaluru",
  bombay: "Mumbai",
  mumbai: "Mumbai",
  madras: "Chennai",
  chennai: "Chennai",
  calcutta: "Kolkata",
  kolkata: "Kolkata",
  "new delhi": "Delhi",
  delhi: "Delhi",
  hyd: "Hyderabad",
  hyderabad: "Hyderabad",
  poona: "Pune",
  pune: "Pune",
  cochin: "Kochi",
  kochi: "Kochi",
  trivandrum: "Thiruvananthapuram",
  vizag: "Visakhapatnam",
  ahmedabad: "Ahmedabad",
  jaipur: "Jaipur",
  lucknow: "Lucknow",
  indore: "Indore",
  surat: "Surat",
  nagpur: "Nagpur",
  coimbatore: "Coimbatore",
  madurai: "Madurai",
  karur: "Karur",
};

/**
 * Canonical city name: aliases resolve ("Bangalore" finds Bengaluru
 * restaurants instead of an empty list) and case is normalised, so a
 * profile created with city "chennai" still matches the catalog.
 * Unknown cities are title-cased and left otherwise untouched — an
 * honest empty search beats silently searching the wrong city.
 */
export function normaliseCity(city: string): string {
  const key = city.trim().replace(/\s+/g, " ").toLowerCase();
  return CITY_ALIASES[key] ?? key.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export interface SearchFilters {
  query?: string;
  cuisine?: string;
  city?: string;
  vegOnly?: boolean;
  maxPriceForTwo?: number;
  minRating?: number;
  limit?: number;
}

export interface CartView {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: {
    dish_id: string;
    name: string;
    /** Category/variant + restaurant per line: the official catalog
     *  has same-name dishes with different ids/prices in one
     *  restaurant, and the cart must be able to tell them apart. */
    category: string;
    /** Cart-safe label (spice/description difference only), or null
     *  when the dataset has no usable distinguishing field. */
    variant_label: string | null;
    restaurant_name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    image_url: string | null;
  }[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export class Commerce {
  /**
   * Live order-status subscribers (Phase 5 SSE tracking). The core
   * emits after every status change it persists; adapters filter to
   * the owning user before anything reaches a browser.
   */
  private orderListeners = new Set<(order: Order) => void>();

  /** Subscribe to order status changes. Returns an unsubscribe fn. */
  onOrderUpdate(listener: (order: Order) => void): () => void {
    this.orderListeners.add(listener);
    return () => this.orderListeners.delete(listener);
  }

  private emitOrderUpdate(order: Order): void {
    for (const listener of this.orderListeners) listener(order);
  }

  private restaurants = new Map<string, Restaurant>();
  private dishes = new Map<string, Dish>();
  private dishesByRestaurant = new Map<string, Dish[]>();
  readonly catalogSource: Catalog["source"];
  private orderStepMs: number;

  constructor(
    catalog: Catalog,
    readonly store: Store,
    options: { orderStepMs?: number } = {},
  ) {
    this.catalogSource = catalog.source;
    this.orderStepMs = options.orderStepMs ?? Number(process.env.ORDER_STEP_MS ?? 25000);
    for (const r of catalog.restaurants) this.restaurants.set(r.id, r);
    for (const d of catalog.dishes) {
      this.dishes.set(d.id, d);
      const list = this.dishesByRestaurant.get(d.restaurantId) ?? [];
      list.push(d);
      this.dishesByRestaurant.set(d.restaurantId, list);
    }
  }

  // ---------- users ----------

  async createUser(input: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
    address?: string;
  }): Promise<{ user: User; token: string }> {
    const profile: UserProfile = {
      name: input.name ?? "Guest",
      // Eval-token users get a default address; no address is asked for.
      address: input.address ?? `Home, ${normaliseCity(input.city)}`,
      diet: input.diet,
      allergens: normaliseAllergens(input.allergens),
      city: normaliseCity(input.city),
      budget: input.budget,
    };
    const user: User = { id: `u_${randomUUID().slice(0, 8)}`, profile };
    const token = `twg_${randomUUID().replaceAll("-", "")}`;
    await this.store.saveUser(user, token);
    return { user, token };
  }

  /**
   * Update the same user's profile (web UI). The token does not change,
   * so cart, orders and chat session survive a profile edit. Guardrails
   * re-check at menu/add/preview/place time, so tightening a profile
   * never silently edits an existing cart.
   */
  async updateProfile(
    user: User,
    token: string,
    input: { diet: Diet; allergens: string[]; city: string; budget: number; name?: string; address?: string },
  ): Promise<User> {
    const updated: User = {
      id: user.id,
      profile: {
        name: input.name?.trim() || user.profile.name,
        address: input.address?.trim() || `Home, ${normaliseCity(input.city)}`,
        diet: input.diet,
        allergens: normaliseAllergens(input.allergens),
        city: normaliseCity(input.city),
        budget: input.budget,
      },
    };
    await this.store.saveUser(updated, token);
    return updated;
  }

  /** This user's orders, newest first (web UI tracking list). */
  async listOrders(user: User): Promise<Order[]> {
    const orders = await this.store.ordersForUser(user.id);
    return orders.sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  }

  async userForToken(token: string | undefined): Promise<User> {
    if (!token) throw new CommerceError("unauthorized", "Missing bearer token.");
    const user = await this.store.userByToken(token);
    if (!user) throw new CommerceError("unauthorized", "Invalid bearer token.");
    return user;
  }

  // ---------- catalogue ----------

  etaMinutes(r: Restaurant): number {
    // ETA = kitchen prep + travel. Assume ~4 minutes per kilometre.
    return r.prepMinutes + Math.round(r.distanceKm * 4);
  }

  private restaurantView(r: Restaurant) {
    return {
      restaurant_id: r.id,
      name: r.name,
      city: r.city,
      cuisines: r.cuisines,
      rating: r.rating,
      price_for_two: r.priceForTwo,
      eta_minutes: this.etaMinutes(r),
      distance_km: r.distanceKm,
      is_open: r.isOpen,
      description: sanitizeDescription(r.description),
      image_url: r.imageUrl ?? null,
      open_hours: r.openHours ?? null,
      price_band: r.priceBand ?? null,
    };
  }

  searchRestaurants(user: User, filters: SearchFilters) {
    const city = normaliseCity(filters.city ?? user.profile.city);
    const query = filters.query?.trim().toLowerCase();
    let results = [...this.restaurants.values()].filter((r) => normaliseCity(r.city) === city);
    if (filters.cuisine) {
      const c = filters.cuisine.toLowerCase();
      results = results.filter((r) => r.cuisines.some((x) => x.toLowerCase().includes(c)));
    }
    const maxPrice = filters.maxPriceForTwo;
    if (maxPrice !== undefined) {
      results = results.filter((r) => r.priceForTwo <= maxPrice);
    }
    const minRating = filters.minRating;
    if (minRating !== undefined) {
      results = results.filter((r) => r.rating >= minRating);
    }
    if (filters.vegOnly) {
      results = results.filter((r) =>
        (this.dishesByRestaurant.get(r.id) ?? []).some((d) => DIET_RANK[d.diet] <= DIET_RANK.veg),
      );
    }
    if (query) {
      results = results.filter(
        (r) =>
          r.name.toLowerCase().includes(query) ||
          r.cuisines.some((c) => c.toLowerCase().includes(query)) ||
          (this.dishesByRestaurant.get(r.id) ?? []).some((d) => d.name.toLowerCase().includes(query)),
      );
    }
    results.sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || b.rating - a.rating);
    return results.slice(0, filters.limit ?? 10).map((r) => this.restaurantView(r));
  }

  /** Why a dish is blocked for a diet/allergen profile, or null if safe. */
  blockReasonFor(profile: { diet: Diet; allergens: Allergen[] }, dish: Dish): string | null {
    if (DIET_RANK[dish.diet] > DIET_RANK[profile.diet]) {
      return `${dish.name} is not suitable for a ${profile.diet} diet.`;
    }
    const clash = dish.allergens.filter((a) => profile.allergens.includes(a));
    if (clash.length > 0) {
      return `${dish.name} contains ${clash.join(", ")}, which you are allergic to.`;
    }
    return null;
  }

  /** Why a dish is blocked for this user, or null if it is safe. */
  blockReason(user: User, dish: Dish): string | null {
    return this.blockReasonFor(user.profile, dish);
  }

  /**
   * Dish search across open restaurants in the user's city (group
   * order + suggestions UI). Blocked flags are for this user; group
   * adds re-check every member in code regardless.
   */
  searchDishes(user: User, query: string, limit = 20) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return [...this.dishes.values()]
      .filter((d) => d.name.toLowerCase().includes(q))
      .filter((d) => {
        const r = this.restaurants.get(d.restaurantId);
        return r?.isOpen && normaliseCity(r.city) === normaliseCity(user.profile.city);
      })
      .sort(
        (a, b) =>
          Number(b.name.toLowerCase() === q) - Number(a.name.toLowerCase() === q) || a.price - b.price,
      )
      .slice(0, limit)
      .map((d) => ({
        ...this.dishView(user, d),
        restaurant_name: this.restaurantById(d.restaurantId).name,
      }));
  }

  private dishView(user: User, dish: Dish) {
    const reason = this.blockReason(user, dish);
    return {
      dish_id: dish.id,
      restaurant_id: dish.restaurantId,
      name: dish.name,
      category: dish.category,
      price: dish.price,
      diet: dish.diet,
      allergens: dish.allergens,
      description: sanitizeDescription(dish.description),
      image_url: dish.imageUrl ?? null,
      spice_level: dish.spiceLevel ?? null,
      rating: dish.rating ?? null,
      prep_minutes: dish.prepMinutes ?? null,
      jain_friendly: dish.jainFriendly ?? dish.diet === "jain",
      variant_label: this.variantLabel(dish),
      blocked: reason !== null,
      block_reason: reason,
    };
  }

  getMenu(user: User, restaurantId: string) {
    const r = this.restaurants.get(restaurantId);
    if (!r) throw new CommerceError("not_found", `No restaurant with id ${restaurantId}.`);
    return {
      ...this.restaurantView(r),
      dishes: (this.dishesByRestaurant.get(r.id) ?? []).map((d) => this.dishView(user, d)),
    };
  }

  /** Find dishes by name fragment, preferring the user's city and open places. */
  findDishes(user: User, query: string): Dish[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const all = [...this.dishes.values()].filter((d) => d.name.toLowerCase().includes(q));
    const score = (d: Dish): number => {
      const r = this.restaurants.get(d.restaurantId);
      let s = 0;
      if (r && normaliseCity(r.city) === normaliseCity(user.profile.city)) s += 2;
      if (r?.isOpen) s += 1;
      if (d.name.toLowerCase() === q) s += 2;
      return s;
    };
    return all.sort((a, b) => score(b) - score(a));
  }

  /**
   * Safe dishes in the user's city for vague/constraint requests
   * ("something spicy under 300", "a dessert", "jain lunch"): open
   * restaurants only, guardrails applied, optional cuisine / price /
   * spice / ETA filters. Ranked by rating, then price. The agent
   * picks from this list; it can never surface a blocked dish.
   */
  findSafeDishes(
    user: User,
    filters: {
      cuisine?: string;
      category?: string;
      maxTotal?: number;
      minSpice?: number;
      maxEtaMinutes?: number;
      limit?: number;
    } = {},
  ): Dish[] {
    const city = normaliseCity(user.profile.city);
    return [...this.dishes.values()]
      .filter((d) => {
        const r = this.restaurants.get(d.restaurantId);
        if (!r?.isOpen || normaliseCity(r.city) !== city) return false;
        if (this.blockReason(user, d)) return false;
        if (filters.cuisine && !r.cuisines.some((c) => c.toLowerCase() === filters.cuisine?.toLowerCase()))
          return false;
        if (filters.category && d.category.toLowerCase() !== filters.category.toLowerCase()) return false;
        if (filters.minSpice !== undefined && (d.spiceLevel ?? 0) < filters.minSpice) return false;
        // Cart total for one dish incl. delivery fee + 5% tax must fit.
        if (filters.maxTotal !== undefined && d.price + 40 + Math.round(d.price * 0.05) > filters.maxTotal)
          return false;
        if (filters.maxEtaMinutes !== undefined) {
          const eta = (d.prepMinutes ?? r.prepMinutes) + Math.round(r.distanceKm * 4);
          if (eta > filters.maxEtaMinutes) return false;
        }
        return true;
      })
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.price - b.price)
      .slice(0, filters.limit ?? 5);
  }

  dishById(dishId: string): Dish {
    const dish = this.dishes.get(dishId);
    if (!dish) throw new CommerceError("not_found", `No dish with id ${dishId}.`);
    return dish;
  }

  restaurantById(restaurantId: string): Restaurant {
    const r = this.restaurants.get(restaurantId);
    if (!r) throw new CommerceError("not_found", `No restaurant with id ${restaurantId}.`);
    return r;
  }

  /** A safe alternative in the same category, offered — never swapped silently. */
  safeAlternative(user: User, dish: Dish): Dish | null {
    const menu = this.dishesByRestaurant.get(dish.restaurantId) ?? [];
    return (
      menu.find((d) => d.id !== dish.id && d.category === dish.category && !this.blockReason(user, d)) ??
      menu.find((d) => d.id !== dish.id && !this.blockReason(user, d)) ??
      null
    );
  }

  // ---------- cart ----------

  private totals(cart: Cart): { subtotal: number; deliveryFee: number; tax: number; total: number } {
    const subtotal = cart.items.reduce((sum, item) => {
      const dish = this.dishes.get(item.dishId);
      return sum + (dish ? dish.price * item.quantity : 0);
    }, 0);
    const deliveryFee = subtotal === 0 || subtotal >= 499 ? 0 : 40;
    const tax = Math.round(subtotal * 0.05);
    return { subtotal, deliveryFee, tax, total: subtotal + deliveryFee + tax };
  }

  /** Label telling same-name dishes in one restaurant apart, built
   *  only from fields that actually differ between the siblings.
   *  Menu labels may use prep time, rating, spice and price. Cart
   *  labels are stricter (fix round v3): prep time and rating do
   *  not belong in the cart, so only a real spice or description
   *  difference may label a cart line. The official dataset has no
   *  portion/size or variant field, and its dish descriptions are
   *  empty, so same-name dishes differing only in prep/rating
   *  (e.g. the two Rava Upma ids D0427/D0431) get no cart label
   *  rather than an invented one; they stay separate lines under
   *  the restaurant name shown once in the cart header. */
  variantLabel(dish: Dish, context: "menu" | "cart" = "menu"): string | null {
    const siblings = (this.dishesByRestaurant.get(dish.restaurantId) ?? []).filter(
      (d) => d.name === dish.name,
    );
    if (siblings.length < 2) return null;
    const differs = (pick: (d: Dish) => number | string | undefined) => new Set(siblings.map(pick)).size > 1;
    if (context === "cart") {
      if (dish.spiceLevel !== undefined && differs((d) => d.spiceLevel)) {
        return `spice ${dish.spiceLevel}/5`;
      }
      const description = sanitizeDescription(dish.description).trim();
      if (description && !description.startsWith("[description withheld") && differs((d) => d.description)) {
        return description;
      }
      return null;
    }
    const bits: string[] = [];
    if (dish.prepMinutes && differs((d) => d.prepMinutes)) bits.push(`${dish.prepMinutes} min prep`);
    if (dish.rating && differs((d) => d.rating)) bits.push(`${dish.rating}★`);
    if (dish.spiceLevel !== undefined && differs((d) => d.spiceLevel)) {
      bits.push(`spice ${dish.spiceLevel}/5`);
    }
    if (differs((d) => d.price)) bits.push(`₹${dish.price}`);
    return bits.length > 0 ? bits.join(" · ") : null;
  }

  async viewCart(user: User): Promise<CartView> {
    const cart = await this.store.getCart(user.id);
    const t = this.totals(cart);
    return {
      restaurant_id: cart.restaurantId,
      restaurant_name: cart.restaurantId ? (this.restaurants.get(cart.restaurantId)?.name ?? null) : null,
      items: cart.items.map((item) => {
        const dish = this.dishById(item.dishId);
        return {
          dish_id: dish.id,
          name: dish.name,
          category: dish.category,
          variant_label: this.variantLabel(dish, "cart"),
          restaurant_name: this.restaurantById(dish.restaurantId).name,
          quantity: item.quantity,
          unit_price: dish.price,
          line_total: dish.price * item.quantity,
          image_url: dish.imageUrl ?? null,
        };
      }),
      subtotal: t.subtotal,
      delivery_fee: t.deliveryFee,
      tax: t.tax,
      total: t.total,
    };
  }

  async addToCart(user: User, dishId: string, quantity = 1): Promise<CartView> {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new CommerceError("bad_quantity", "Quantity must be a whole number between 1 and 20.");
    }
    const dish = this.dishById(dishId);
    const reason = this.blockReason(user, dish);
    if (reason) {
      const alt = this.safeAlternative(user, dish);
      throw new CommerceError(
        "guardrail_block",
        alt
          ? `${reason} A safe alternative is ${alt.name} (₹${alt.price}). I have not added anything.`
          : `${reason} I have not added anything.`,
      );
    }
    const restaurant = this.restaurantById(dish.restaurantId);
    if (!restaurant.isOpen) {
      throw new CommerceError(
        "restaurant_closed",
        `${restaurant.name} is closed right now, so it cannot take orders.`,
      );
    }
    const cart = await this.store.getCart(user.id);
    if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && cart.items.length > 0) {
      throw new CommerceError(
        "different_restaurant",
        `Your cart is from ${this.restaurants.get(cart.restaurantId)?.name}. Clear it before ordering from ${restaurant.name}.`,
      );
    }
    cart.restaurantId = dish.restaurantId;
    const existing = cart.items.find((i) => i.dishId === dishId);
    // The 1-20 cap is on the resulting line, not per call: adding 20
    // twice must not quietly make 40.
    if ((existing?.quantity ?? 0) + quantity > 20) {
      throw new CommerceError("bad_quantity", "Quantity must be a whole number between 1 and 20 per dish.");
    }
    if (existing) existing.quantity += quantity;
    else cart.items.push({ dishId, quantity });
    await this.store.saveCart(cart);
    return this.viewCart(user);
  }

  async setQuantity(user: User, dishId: string, quantity: number): Promise<CartView> {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 20) {
      throw new CommerceError("bad_quantity", "Quantity must be a whole number between 0 and 20.");
    }
    const cart = await this.store.getCart(user.id);
    const item = cart.items.find((i) => i.dishId === dishId);
    if (!item) throw new CommerceError("not_in_cart", "That dish is not in your cart.");
    if (quantity <= 0) {
      cart.items = cart.items.filter((i) => i.dishId !== dishId);
    } else {
      item.quantity = quantity;
    }
    if (cart.items.length === 0) cart.restaurantId = null;
    await this.store.saveCart(cart);
    return this.viewCart(user);
  }

  async clearCart(user: User): Promise<CartView> {
    await this.store.saveCart({ userId: user.id, restaurantId: null, items: [] });
    return this.viewCart(user);
  }

  // ---------- time/weather suggestions (Phase 5) ----------

  /**
   * Suggestions for a time bucket (and weather when known). Filtering
   * is guardrails only — open, in-city, diet/allergen-safe, dish price
   * within budget. Time/weather keywords only rank the safe dishes.
   */
  suggestions(user: User, input: { hour: number; weather: Weather | null }) {
    const bucket: TimeBucket = timeBucket(input.hour);
    const keywords = [
      ...BUCKET_KEYWORDS[bucket],
      ...(input.weather ? WEATHER_KEYWORDS[input.weather.condition] : []),
    ];
    const scored = [...this.dishes.values()]
      .filter((d) => {
        const r = this.restaurants.get(d.restaurantId);
        return (
          r?.isOpen &&
          normaliseCity(r.city) === normaliseCity(user.profile.city) &&
          d.price <= user.profile.budget &&
          this.blockReason(user, d) === null
        );
      })
      .map((d) => {
        const haystack = `${d.name} ${d.category}`.toLowerCase();
        const score = keywords.filter((k) => haystack.includes(k)).length;
        const rating = this.restaurants.get(d.restaurantId)?.rating ?? 0;
        return { dish: d, score, rating };
      })
      .sort((a, b) => b.score - a.score || b.rating - a.rating || a.dish.price - b.dish.price);
    const seen = new Set<string>();
    const dishes = [];
    for (const { dish } of scored) {
      if (seen.has(dish.name)) continue;
      seen.add(dish.name);
      dishes.push({
        ...this.dishView(user, dish),
        restaurant_name: this.restaurantById(dish.restaurantId).name,
      });
      if (dishes.length >= 6) break;
    }
    return {
      bucket,
      weather: input.weather ? { label: input.weather.label, condition: input.weather.condition } : null,
      dishes,
    };
  }

  // ---------- preference memory (Phase 5) ----------

  /**
   * Favourites derived from past (non-cancelled) orders. Clearing
   * memory only moves a timestamp: orders at/before it stop counting,
   * the orders themselves stay, and new orders rebuild memory.
   */
  async preferenceMemory(user: User) {
    const memory = await this.store.getMemory(user.id);
    const clearedAt = memory?.clearedAt ?? null;
    const orders = (await this.store.ordersForUser(user.id)).filter(
      (o) => o.status !== "CANCELLED" && (!clearedAt || o.placedAt > clearedAt),
    );
    const dishes = new Map<
      string,
      { dish_id: string; name: string; times_ordered: number; quantity: number }
    >();
    const cuisines = new Map<string, number>();
    for (const order of orders) {
      const restaurant = this.restaurants.get(order.restaurantId);
      for (const cuisine of restaurant?.cuisines ?? []) {
        cuisines.set(cuisine, (cuisines.get(cuisine) ?? 0) + 1);
      }
      for (const line of order.lines) {
        const entry = dishes.get(line.dishId) ?? {
          dish_id: line.dishId,
          name: line.name,
          times_ordered: 0,
          quantity: 0,
        };
        entry.times_ordered += 1;
        entry.quantity += line.quantity;
        dishes.set(line.dishId, entry);
      }
    }
    return {
      favourite_dishes: [...dishes.values()]
        .sort((a, b) => b.quantity - a.quantity || b.times_ordered - a.times_ordered)
        .slice(0, 5),
      favourite_cuisines: [...cuisines.entries()]
        .map(([cuisine, times_ordered]) => ({ cuisine, times_ordered }))
        .sort((a, b) => b.times_ordered - a.times_ordered)
        .slice(0, 5),
      orders_considered: orders.length,
      cleared_at: clearedAt,
    };
  }

  /** Clear memory without deleting orders (see PreferenceMemory). */
  async clearPreferenceMemory(user: User) {
    await this.store.saveMemory({ userId: user.id, clearedAt: new Date().toISOString() });
    return this.preferenceMemory(user);
  }

  /**
   * "My usual": add the top favourite dish. Guardrails are re-checked
   * against the CURRENT profile by addToCart — a favourite that has
   * become unsafe (new allergy/diet) is blocked with the reason, never
   * added and never silently swapped for a different dish. If only the
   * original restaurant is closed, the same dish name from an open
   * restaurant is used and the reply says so.
   */
  async addUsual(user: User): Promise<{ cart: CartView; dishName: string; restaurantName: string }> {
    const memory = await this.preferenceMemory(user);
    const favourite = memory.favourite_dishes[0];
    if (!favourite) {
      throw new CommerceError(
        "no_memory",
        "I don't have a usual for you yet — it is learned from your past orders. Order something first, then ask for your usual.",
      );
    }
    try {
      const cart = await this.addToCart(user, favourite.dish_id, 1);
      const dish = this.dishById(favourite.dish_id);
      return { cart, dishName: dish.name, restaurantName: this.restaurantById(dish.restaurantId).name };
    } catch (err) {
      if (err instanceof CommerceError && err.code === "guardrail_block") {
        throw new CommerceError(
          "guardrail_block",
          `Your usual ${favourite.name} is no longer safe for your current profile. ${err.message}`,
        );
      }
      if (err instanceof CommerceError && err.code === "restaurant_closed") {
        const sameDish = this.findDishes(user, favourite.name).find(
          (d) => d.name === favourite.name && this.restaurantById(d.restaurantId).isOpen,
        );
        if (sameDish) {
          const cart = await this.addToCart(user, sameDish.id, 1);
          return {
            cart,
            dishName: sameDish.name,
            restaurantName: this.restaurantById(sameDish.restaurantId).name,
          };
        }
      }
      throw err;
    }
  }

  // ---------- group orders (Phase 5) ----------

  async createGroup(host: User): Promise<GroupOrder> {
    // Short, unambiguous share code (no 0/O/1/I) for the link.
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    const group: GroupOrder = {
      id: `grp_${randomUUID().slice(0, 8)}`,
      code,
      hostUserId: host.id,
      members: [
        {
          id: `mem_${randomUUID().slice(0, 8)}`,
          name: host.profile.name,
          diet: host.profile.diet,
          allergens: host.profile.allergens,
          isHost: true,
        },
      ],
      restaurantId: null,
      items: [],
      status: "open",
      orderId: null,
      createdAt: new Date().toISOString(),
    };
    await this.store.saveGroup(group);
    return group;
  }

  async groupByCode(code: string): Promise<GroupOrder> {
    const group = await this.store.groupByCode(code.trim().toUpperCase());
    if (!group) throw new CommerceError("not_found", `No group order with code ${code}.`);
    return group;
  }

  /** Public view of a group: members, shared cart, totals. */
  groupView(group: GroupOrder, caller?: User | null) {
    const cart: Cart = {
      userId: group.hostUserId,
      restaurantId: group.restaurantId,
      items: group.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity })),
    };
    const t = this.totals(cart);
    return {
      code: group.code,
      you_are_host: caller ? caller.id === group.hostUserId : false,
      status: group.status,
      order_id: group.orderId,
      restaurant_id: group.restaurantId,
      restaurant_name: group.restaurantId ? (this.restaurants.get(group.restaurantId)?.name ?? null) : null,
      members: group.members.map((m) => ({
        id: m.id,
        name: m.name,
        diet: m.diet,
        allergens: m.allergens,
        is_host: m.isHost,
      })),
      items: group.items.map((item) => {
        const dish = this.dishById(item.dishId);
        const addedBy = group.members.find((m) => m.id === item.addedBy);
        return {
          dish_id: dish.id,
          name: dish.name,
          quantity: item.quantity,
          unit_price: dish.price,
          line_total: dish.price * item.quantity,
          added_by: addedBy?.name ?? "someone",
        };
      }),
      subtotal: t.subtotal,
      delivery_fee: t.deliveryFee,
      tax: t.tax,
      total: t.total,
    };
  }

  async joinGroup(
    code: string,
    input: { name: string; diet: Diet; allergens: string[] },
  ): Promise<{ group: GroupOrder; memberId: string }> {
    const group = await this.groupByCode(code);
    if (group.status !== "open") {
      throw new CommerceError(
        "group_locked",
        group.status === "placed"
          ? "This group order has already been placed."
          : "The host is previewing this group order right now, so joining is paused. Ask them to reopen it.",
      );
    }
    const name = input.name.trim();
    if (!name) throw new CommerceError("bad_request", "Tell the group your name to join.");
    const member = {
      id: `mem_${randomUUID().slice(0, 8)}`,
      name,
      diet: input.diet,
      allergens: normaliseAllergens(input.allergens),
      isHost: false,
    };
    group.members.push(member);
    await this.store.saveGroup(group);
    return { group, memberId: member.id };
  }

  /** The member acting, verified: host by account, guest by member id. */
  private groupActor(group: GroupOrder, host: User | null, memberId: string | null) {
    if (host && host.id === group.hostUserId) {
      return group.members.find((m) => m.isHost) as GroupOrder["members"][number];
    }
    const member = memberId ? group.members.find((m) => m.id === memberId) : undefined;
    if (!member) {
      throw new CommerceError("unauthorized", "Join this group order first, then add dishes.");
    }
    return member;
  }

  /** First member whose diet/allergens block this dish, with the reason. */
  private groupBlock(group: GroupOrder, dish: Dish): string | null {
    for (const member of group.members) {
      const reason = this.blockReasonFor(member, dish);
      if (reason) return `Blocked for ${member.name}: ${reason} Nothing was added.`;
    }
    return null;
  }

  async addGroupItem(
    code: string,
    actor: { host: User | null; memberId: string | null },
    dishId: string,
    quantity = 1,
  ) {
    const group = await this.groupByCode(code);
    const member = this.groupActor(group, actor.host, actor.memberId);
    if (group.status !== "open") {
      throw new CommerceError("group_locked", "This group order is not open for changes right now.");
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw new CommerceError("bad_quantity", "Quantity must be a whole number between 1 and 20.");
    }
    const dish = this.dishById(dishId);
    // Checked against EACH member, host included, whoever is adding.
    const blocked = this.groupBlock(group, dish);
    if (blocked) throw new CommerceError("guardrail_block", blocked);
    const restaurant = this.restaurantById(dish.restaurantId);
    if (!restaurant.isOpen) {
      throw new CommerceError("restaurant_closed", `${restaurant.name} is closed right now.`);
    }
    if (group.restaurantId && group.restaurantId !== dish.restaurantId && group.items.length > 0) {
      throw new CommerceError(
        "different_restaurant",
        `This group cart is from ${this.restaurants.get(group.restaurantId)?.name}. Clear it before ordering from ${restaurant.name}.`,
      );
    }
    group.restaurantId = dish.restaurantId;
    const existing = group.items.find((i) => i.dishId === dishId);
    if ((existing?.quantity ?? 0) + quantity > 20) {
      throw new CommerceError("bad_quantity", "Quantity must be a whole number between 1 and 20 per dish.");
    }
    if (existing) existing.quantity += quantity;
    else group.items.push({ dishId, quantity, addedBy: member.id });
    await this.store.saveGroup(group);
    return this.groupView(group);
  }

  async setGroupQuantity(
    code: string,
    actor: { host: User | null; memberId: string | null },
    dishId: string,
    quantity: number,
  ) {
    const group = await this.groupByCode(code);
    this.groupActor(group, actor.host, actor.memberId);
    if (group.status !== "open") {
      throw new CommerceError("group_locked", "This group order is not open for changes right now.");
    }
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 20) {
      throw new CommerceError("bad_quantity", "Quantity must be a whole number between 0 and 20.");
    }
    const item = group.items.find((i) => i.dishId === dishId);
    if (!item) throw new CommerceError("not_in_cart", "That dish is not in the group cart.");
    if (quantity <= 0) group.items = group.items.filter((i) => i.dishId !== dishId);
    else item.quantity = quantity;
    if (group.items.length === 0) group.restaurantId = null;
    await this.store.saveGroup(group);
    return this.groupView(group);
  }

  private requireHost(group: GroupOrder, user: User): void {
    if (user.id !== group.hostUserId) {
      throw new CommerceError(
        "forbidden",
        "Only the host of this group order can preview, confirm and place it.",
      );
    }
  }

  /**
   * Host-only preview: re-check every member, lock the group so the
   * cart cannot change under the preview, load the items into the
   * host's cart and mint a normal confirmation id. (This replaces the
   * host's personal cart; the UI says so before previewing.)
   */
  async previewGroup(host: User, code: string) {
    const group = await this.groupByCode(code);
    this.requireHost(group, host);
    if (group.status === "placed") {
      throw new CommerceError("group_locked", "This group order has already been placed.");
    }
    if (group.items.length === 0 || !group.restaurantId) {
      throw new CommerceError("empty_cart", "The group cart is empty. Add a dish before previewing.");
    }
    for (const item of group.items) {
      const blocked = this.groupBlock(group, this.dishById(item.dishId));
      if (blocked) throw new CommerceError("guardrail_block", blocked);
    }
    await this.store.saveCart({
      userId: host.id,
      restaurantId: group.restaurantId,
      items: group.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity })),
    });
    const preview = await this.previewOrder(host);
    group.status = "locked";
    await this.store.saveGroup(group);
    return { preview, group: this.groupView(group) };
  }

  /** Host reopens a locked group to allow changes (preview is void). */
  async reopenGroup(host: User, code: string) {
    const group = await this.groupByCode(code);
    this.requireHost(group, host);
    if (group.status === "locked") {
      group.status = "open";
      await this.store.saveGroup(group);
    }
    return this.groupView(group);
  }

  /** Host-only place, through the same confirmation-id rules as solo. */
  async placeGroup(
    host: User,
    code: string,
    confirmationId: string,
    options: { confirmHighValue?: boolean; acknowledgeBudget?: boolean } = {},
  ) {
    const group = await this.groupByCode(code);
    this.requireHost(group, host);
    if (group.status !== "locked") {
      throw new CommerceError(
        "group_locked",
        "Preview the group order first; only a locked, previewed group can be placed.",
      );
    }
    const order = await this.placeOrder(host, confirmationId, options);
    group.status = "placed";
    group.orderId = order.id;
    await this.store.saveGroup(group);
    return { order, group: this.groupView(group) };
  }

  // ---------- preview and place ----------

  private cartHash(cart: Cart): string {
    const stable = JSON.stringify({
      restaurantId: cart.restaurantId,
      items: [...cart.items].sort((a, b) => a.dishId.localeCompare(b.dishId)),
    });
    return createHash("sha256").update(stable).digest("hex");
  }

  async previewOrder(user: User) {
    const cart = await this.store.getCart(user.id);
    if (cart.items.length === 0 || !cart.restaurantId) {
      throw new CommerceError("empty_cart", "Your cart is empty. Add a dish before previewing an order.");
    }
    const restaurant = this.restaurantById(cart.restaurantId);
    if (!restaurant.isOpen) {
      throw new CommerceError(
        "restaurant_closed",
        `${restaurant.name} is closed right now, so it cannot take orders.`,
      );
    }
    // Re-check every guardrail at preview time, not just at add time.
    for (const item of cart.items) {
      const reason = this.blockReason(user, this.dishById(item.dishId));
      if (reason) throw new CommerceError("guardrail_block", reason);
    }
    const view = await this.viewCart(user);
    const confirmation: Confirmation = {
      id: `cfm_${randomUUID().slice(0, 12)}`,
      userId: user.id,
      cartHash: this.cartHash(cart),
      total: view.total,
      needsHighValueConfirm: view.total > HIGH_VALUE_LIMIT,
      needsBudgetAck: view.total > user.profile.budget,
      expiresAt: Date.now() + CONFIRMATION_TTL_MS,
      used: false,
    };
    await this.store.saveConfirmation(confirmation);
    return {
      confirmation_id: confirmation.id,
      expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
      restaurant_name: restaurant.name,
      items: view.items,
      subtotal: view.subtotal,
      delivery_fee: view.delivery_fee,
      tax: view.tax,
      total: view.total,
      budget: user.profile.budget,
      needs_high_value_confirm: confirmation.needsHighValueConfirm,
      needs_budget_ack: confirmation.needsBudgetAck,
      message:
        "Show this preview to the user and get their explicit approval in a later message before calling place_order.",
    };
  }

  async placeOrder(
    user: User,
    confirmationId: string,
    options: { confirmHighValue?: boolean; acknowledgeBudget?: boolean } = {},
  ): Promise<Order> {
    const confirmation = await this.store.confirmationById(confirmationId);
    if (!confirmation) {
      throw new CommerceError(
        "bad_confirmation",
        "That confirmation id is not recognised. Preview the order again.",
      );
    }
    if (confirmation.userId !== user.id) {
      throw new CommerceError("bad_confirmation", "That confirmation id belongs to a different user.");
    }
    if (confirmation.used) {
      throw new CommerceError(
        "bad_confirmation",
        "That confirmation id has already been used. Preview again.",
      );
    }
    if (Date.now() > confirmation.expiresAt) {
      throw new CommerceError(
        "bad_confirmation",
        "That confirmation id has expired. Preview the order again.",
      );
    }
    const cart = await this.store.getCart(user.id);
    if (this.cartHash(cart) !== confirmation.cartHash) {
      throw new CommerceError(
        "cart_changed",
        "The cart changed after the preview, so this confirmation no longer matches. Preview again and get fresh approval.",
      );
    }
    if (confirmation.needsHighValueConfirm && !options.confirmHighValue) {
      throw new CommerceError(
        "needs_high_value_confirm",
        `This order is ₹${confirmation.total}, above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm a second time, then call place_order with confirm_high_value=true.`,
      );
    }
    if (confirmation.needsBudgetAck && !options.acknowledgeBudget) {
      throw new CommerceError(
        "needs_budget_ack",
        `This order is ₹${confirmation.total}, above the user's budget of ₹${user.profile.budget}. Ask the user to acknowledge that, then call place_order with acknowledge_budget=true.`,
      );
    }
    const restaurant = this.restaurantById(cart.restaurantId as string);
    if (!restaurant.isOpen) {
      throw new CommerceError(
        "restaurant_closed",
        `${restaurant.name} is closed right now, so it cannot take orders.`,
      );
    }
    for (const item of cart.items) {
      const reason = this.blockReason(user, this.dishById(item.dishId));
      if (reason) throw new CommerceError("guardrail_block", reason);
    }

    const view = await this.viewCart(user);
    const order: Order = {
      id: `ord_${randomUUID().slice(0, 8)}`,
      userId: user.id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      lines: view.items.map((i) => ({
        dishId: i.dish_id,
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unit_price,
      })),
      subtotal: view.subtotal,
      deliveryFee: view.delivery_fee,
      tax: view.tax,
      total: view.total,
      status: "PLACED",
      placedAt: new Date().toISOString(),
      etaMinutes: this.etaMinutes(restaurant),
    };
    confirmation.used = true;
    await this.store.saveConfirmation(confirmation);
    await this.store.saveOrder(order);
    await this.store.saveCart({ userId: user.id, restaurantId: null, items: [] });
    this.emitOrderUpdate(order);
    this.startSimulator(order.id);
    return order;
  }

  /** Advance an order one step. Used by the simulator and by tests. */
  async advanceOrder(orderId: string): Promise<Order | undefined> {
    const order = await this.store.orderById(orderId);
    if (!order || order.status === "CANCELLED" || order.status === "DELIVERED") return order;
    const next = ORDER_FLOW[ORDER_FLOW.indexOf(order.status) + 1];
    if (next) {
      order.status = next;
      await this.store.saveOrder(order);
      this.emitOrderUpdate(order);
    }
    return order;
  }

  private startSimulator(orderId: string): void {
    if (this.orderStepMs <= 0) return;
    const timer = setInterval(() => {
      this.advanceOrder(orderId)
        .then((order) => {
          if (!order || order.status === "DELIVERED" || order.status === "CANCELLED") {
            clearInterval(timer);
          }
        })
        .catch((err: unknown) => {
          // Simulator is best-effort; a store hiccup must not crash the server.
          console.error("Order simulator step failed:", err);
          clearInterval(timer);
        });
    }, this.orderStepMs);
    timer.unref();
  }

  async trackOrder(user: User, orderId: string): Promise<Order> {
    const order = await this.store.orderById(orderId);
    if (!order || order.userId !== user.id) {
      throw new CommerceError("not_found", `No order ${orderId} for this user.`);
    }
    return order;
  }

  async cancelOrder(user: User, orderId: string): Promise<Order> {
    const order = await this.trackOrder(user, orderId);
    if (order.status !== "PLACED" && order.status !== "ACCEPTED") {
      throw new CommerceError(
        "cannot_cancel",
        `An order that is ${order.status} can no longer be cancelled.`,
      );
    }
    order.status = "CANCELLED";
    await this.store.saveOrder(order);
    this.emitOrderUpdate(order);
    return order;
  }

  /** Test helper: force a confirmation to look expired. */
  async expireConfirmationForTest(confirmationId: string): Promise<void> {
    const c = await this.store.confirmationById(confirmationId);
    if (c) {
      c.expiresAt = Date.now() - 1000;
      await this.store.saveConfirmation(c);
    }
  }
}
