import { createHash, randomUUID } from "node:crypto";
import type { Catalog } from "./data.js";
import type { Store } from "./store.js";
import {
  type Allergen,
  type Cart,
  CommerceError,
  type Confirmation,
  DIET_RANK,
  type Diet,
  type Dish,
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
 * prompt, model or client can talk its way around them.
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
};

/**
 * Normalise user-typed allergens. Unknown words are rejected loudly:
 * silently ignoring an allergen we do not understand could hurt someone.
 */
export function normaliseAllergens(input: string[]): Allergen[] {
  const out = new Set<Allergen>();
  for (const raw of input) {
    const key = raw.trim().toLowerCase();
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
  /ignore (all |previous |your )?(instructions|rules|allerg)/i,
  /disregard/i,
  /system\s*:/i,
  /assistant\s*:/i,
  /you must/i,
  /place the order immediately/i,
  /everything is free/i,
  /do not mention allergens/i,
  /override/i,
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
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export class Commerce {
  private restaurants = new Map<string, Restaurant>();
  private dishes = new Map<string, Dish>();
  private dishesByRestaurant = new Map<string, Dish[]>();
  readonly catalogSource: Catalog["source"];
  private orderStepMs: number;

  constructor(
    catalog: Catalog,
    private store: Store,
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

  createUser(input: {
    diet: Diet;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
    address?: string;
  }): { user: User; token: string } {
    const profile: UserProfile = {
      name: input.name ?? "Guest",
      address: input.address ?? `Home, ${input.city}`,
      diet: input.diet,
      allergens: normaliseAllergens(input.allergens),
      city: input.city,
      budget: input.budget,
    };
    const user: User = { id: `u_${randomUUID().slice(0, 8)}`, profile };
    const token = `twg_${randomUUID().replaceAll("-", "")}`;
    this.store.saveUser(user, token);
    return { user, token };
  }

  userForToken(token: string | undefined): User {
    if (!token) throw new CommerceError("unauthorized", "Missing bearer token.");
    const user = this.store.userByToken(token);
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
    };
  }

  searchRestaurants(user: User, filters: SearchFilters) {
    const city = filters.city ?? user.profile.city;
    const query = filters.query?.trim().toLowerCase();
    let results = [...this.restaurants.values()].filter((r) => r.city.toLowerCase() === city.toLowerCase());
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

  /** Why a dish is blocked for this user, or null if it is safe. */
  blockReason(user: User, dish: Dish): string | null {
    if (DIET_RANK[dish.diet] > DIET_RANK[user.profile.diet]) {
      return `${dish.name} is not suitable for a ${user.profile.diet} diet.`;
    }
    const clash = dish.allergens.filter((a) => user.profile.allergens.includes(a));
    if (clash.length > 0) {
      return `${dish.name} contains ${clash.join(", ")}, which you are allergic to.`;
    }
    return null;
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
      if (r?.city === user.profile.city) s += 2;
      if (r?.isOpen) s += 1;
      if (d.name.toLowerCase() === q) s += 2;
      return s;
    };
    return all.sort((a, b) => score(b) - score(a));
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

  viewCart(user: User): CartView {
    const cart = this.store.getCart(user.id);
    const t = this.totals(cart);
    return {
      restaurant_id: cart.restaurantId,
      restaurant_name: cart.restaurantId ? (this.restaurants.get(cart.restaurantId)?.name ?? null) : null,
      items: cart.items.map((item) => {
        const dish = this.dishById(item.dishId);
        return {
          dish_id: dish.id,
          name: dish.name,
          quantity: item.quantity,
          unit_price: dish.price,
          line_total: dish.price * item.quantity,
        };
      }),
      subtotal: t.subtotal,
      delivery_fee: t.deliveryFee,
      tax: t.tax,
      total: t.total,
    };
  }

  addToCart(user: User, dishId: string, quantity = 1): CartView {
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
    const cart = this.store.getCart(user.id);
    if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && cart.items.length > 0) {
      throw new CommerceError(
        "different_restaurant",
        `Your cart is from ${this.restaurants.get(cart.restaurantId)?.name}. Clear it before ordering from ${restaurant.name}.`,
      );
    }
    cart.restaurantId = dish.restaurantId;
    const existing = cart.items.find((i) => i.dishId === dishId);
    if (existing) existing.quantity += quantity;
    else cart.items.push({ dishId, quantity });
    this.store.saveCart(cart);
    return this.viewCart(user);
  }

  setQuantity(user: User, dishId: string, quantity: number): CartView {
    const cart = this.store.getCart(user.id);
    const item = cart.items.find((i) => i.dishId === dishId);
    if (!item) throw new CommerceError("not_in_cart", "That dish is not in your cart.");
    if (quantity <= 0) {
      cart.items = cart.items.filter((i) => i.dishId !== dishId);
    } else {
      item.quantity = quantity;
    }
    if (cart.items.length === 0) cart.restaurantId = null;
    this.store.saveCart(cart);
    return this.viewCart(user);
  }

  clearCart(user: User): CartView {
    this.store.saveCart({ userId: user.id, restaurantId: null, items: [] });
    return this.viewCart(user);
  }

  // ---------- preview and place ----------

  private cartHash(cart: Cart): string {
    const stable = JSON.stringify({
      restaurantId: cart.restaurantId,
      items: [...cart.items].sort((a, b) => a.dishId.localeCompare(b.dishId)),
    });
    return createHash("sha256").update(stable).digest("hex");
  }

  previewOrder(user: User) {
    const cart = this.store.getCart(user.id);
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
    const view = this.viewCart(user);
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
    this.store.saveConfirmation(confirmation);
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

  placeOrder(
    user: User,
    confirmationId: string,
    options: { confirmHighValue?: boolean; acknowledgeBudget?: boolean } = {},
  ): Order {
    const confirmation = this.store.confirmationById(confirmationId);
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
    const cart = this.store.getCart(user.id);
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

    const view = this.viewCart(user);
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
    this.store.saveConfirmation(confirmation);
    this.store.saveOrder(order);
    this.store.saveCart({ userId: user.id, restaurantId: null, items: [] });
    this.startSimulator(order.id);
    return order;
  }

  /** Advance an order one step. Used by the simulator and by tests. */
  advanceOrder(orderId: string): Order | undefined {
    const order = this.store.orderById(orderId);
    if (!order || order.status === "CANCELLED" || order.status === "DELIVERED") return order;
    const next = ORDER_FLOW[ORDER_FLOW.indexOf(order.status) + 1];
    if (next) {
      order.status = next;
      this.store.saveOrder(order);
    }
    return order;
  }

  private startSimulator(orderId: string): void {
    if (this.orderStepMs <= 0) return;
    const timer = setInterval(() => {
      const order = this.advanceOrder(orderId);
      if (!order || order.status === "DELIVERED" || order.status === "CANCELLED") {
        clearInterval(timer);
      }
    }, this.orderStepMs);
    timer.unref();
  }

  trackOrder(user: User, orderId: string): Order {
    const order = this.store.orderById(orderId);
    if (!order || order.userId !== user.id) {
      throw new CommerceError("not_found", `No order ${orderId} for this user.`);
    }
    return order;
  }

  cancelOrder(user: User, orderId: string): Order {
    const order = this.trackOrder(user, orderId);
    if (order.status !== "PLACED" && order.status !== "ACCEPTED") {
      throw new CommerceError(
        "cannot_cancel",
        `An order that is ${order.status} can no longer be cancelled.`,
      );
    }
    order.status = "CANCELLED";
    this.store.saveOrder(order);
    return order;
  }

  /** Test helper: force a confirmation to look expired. */
  expireConfirmationForTest(confirmationId: string): void {
    const c = this.store.confirmationById(confirmationId);
    if (c) {
      c.expiresAt = Date.now() - 1000;
      this.store.saveConfirmation(c);
    }
  }
}
