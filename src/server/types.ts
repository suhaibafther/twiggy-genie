/**
 * Shared types for Twiggy Genie.
 *
 * One commerce core holds every ordering rule. REST, MCP and the Genie
 * chat agent are thin adapters that all call the same core, so a rule
 * fixed once is fixed everywhere.
 */

/** Diets form a ladder: a stricter diet is a subset of the next one. */
export type Diet = "jain" | "veg" | "eggetarian" | "nonveg";

export const DIET_RANK: Record<Diet, number> = {
  jain: 0,
  veg: 1,
  eggetarian: 2,
  nonveg: 3,
};

/** Standard allergen names used everywhere inside the system. */
export const STANDARD_ALLERGENS = [
  "peanut",
  "tree_nut",
  "milk",
  "egg",
  "gluten",
  "soy",
  "sesame",
  "fish",
  "shellfish",
  "mustard",
] as const;

export type Allergen = (typeof STANDARD_ALLERGENS)[number];

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisines: string[];
  rating: number;
  priceForTwo: number;
  prepMinutes: number;
  distanceKm: number;
  isOpen: boolean;
  /** Untrusted text from the dataset. Never pass raw to an assistant. */
  description: string;
}

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  category: string;
  price: number;
  /** The strictest diet that may eat this dish. */
  diet: Diet;
  allergens: Allergen[];
  description: string;
}

export interface UserProfile {
  name: string;
  address: string;
  diet: Diet;
  allergens: Allergen[];
  city: string;
  /** Default budget in rupees. Orders above it need acknowledgement. */
  budget: number;
}

export interface User {
  id: string;
  profile: UserProfile;
}

export interface CartItem {
  dishId: string;
  quantity: number;
}

export interface Cart {
  userId: string;
  /** A cart belongs to one restaurant, like real food apps. */
  restaurantId: string | null;
  items: CartItem[];
}

export type OrderStatus =
  "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";

export const ORDER_FLOW: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export interface OrderLine {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface Order {
  id: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  lines: OrderLine[];
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  status: OrderStatus;
  placedAt: string;
  etaMinutes: number;
}

/**
 * A previewed order waiting for explicit confirmation.
 *
 * The confirmation id is minted by server code, bound to one user and
 * one exact cart (via cartHash), expires quickly, and works once.
 * That is what stops an agent from previewing and placing in one turn
 * or quietly changing the cart after the user said yes.
 */
export interface Confirmation {
  id: string;
  userId: string;
  cartHash: string;
  total: number;
  needsHighValueConfirm: boolean;
  needsBudgetAck: boolean;
  expiresAt: number;
  used: boolean;
}

/** Error type the adapters turn into clean API/tool errors. */
export class CommerceError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
