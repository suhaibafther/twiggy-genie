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
  /** Optional photo from the official dataset; UI falls back to generated art. */
  imageUrl?: string;
  /** Official dataset coordinates; ETA travel time is haversine from city centre. */
  lat?: number;
  lng?: number;
  /** Official dataset opening hours, e.g. "10:00-23:00" (display; isOpen gates orders). */
  openHours?: string;
  /** Official dataset price band 1-4; priceForTwo is derived from it. */
  priceBand?: number;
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
  /** Optional photo from the official dataset; UI falls back to generated art. */
  imageUrl?: string;
  /** Official dataset extras, preserved for UI/agent ranking. */
  spiceLevel?: number;
  rating?: number;
  prepMinutes?: number;
  jainFriendly?: boolean;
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

/** A preview waiting inside a Genie chat session for a clear yes. */
export interface PendingPreview {
  confirmationId: string;
  total: number;
  needsHighValue: boolean;
  needsBudgetAck: boolean;
  stage: "awaiting_yes" | "awaiting_second_yes";
}

/**
 * Genie chat session state. Persisted through the Store from Phase 2,
 * so a pending preview survives a server restart. The confirmation id
 * lives here, in server state, never with a model.
 */
export interface ChatSession {
  id: string;
  userId: string;
  pending: PendingPreview | null;
  clarifyOptions: Dish[];
  clarifyQuantity: number;
  lastDishId: string | null;
  lastOrderId: string | null;
  lastSeenAt: number;
}

/**
 * Preference memory (Phase 5): favourites are DERIVED from past
 * orders, never stored as a separate profile. The only persisted
 * state is when the user cleared memory; orders at or before that
 * moment stop counting, but the orders themselves are never deleted.
 * New orders after a clear rebuild memory from scratch.
 */
export interface PreferenceMemory {
  userId: string;
  clearedAt: string | null;
}

/**
 * Shared-link group order (Phase 5). The host is a real user; guests
 * join with just a name, diet and allergens (no account). Every dish
 * added is checked against EACH member's diet/allergens. Only the
 * host can preview/confirm/place: previewing locks the group and
 * loads its items into the host's cart, so the exact same
 * confirmation-id machinery guards the group order too.
 */
export interface GroupMember {
  id: string;
  name: string;
  diet: Diet;
  allergens: Allergen[];
  isHost: boolean;
}

export interface GroupItem {
  dishId: string;
  quantity: number;
  addedBy: string;
}

export interface GroupOrder {
  id: string;
  /** Short share code in the link; knowing it is how guests join. */
  code: string;
  hostUserId: string;
  members: GroupMember[];
  restaurantId: string | null;
  items: GroupItem[];
  status: "open" | "locked" | "placed";
  orderId: string | null;
  createdAt: string;
}

/** Error type the adapters turn into clean API/tool errors. */
export class CommerceError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
