/** Shapes returned by the REST API (src/server/api.ts). The client holds
 * no ordering rules; it only renders what the commerce core decided. */

export type Diet = "jain" | "veg" | "eggetarian" | "nonveg";

export interface Profile {
  name: string;
  address: string;
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

export interface Restaurant {
  restaurant_id: string;
  name: string;
  city: string;
  cuisines: string[];
  rating: number;
  price_for_two: number;
  eta_minutes: number;
  distance_km: number;
  is_open: boolean;
  description: string;
  /** Optional photo; FoodArt generates premium art when absent. */
  image_url?: string | null;
}

export interface Dish {
  dish_id: string;
  restaurant_id: string;
  name: string;
  category: string;
  price: number;
  diet: Diet;
  allergens: string[];
  description: string;
  blocked: boolean;
  block_reason: string | null;
  variant_label?: string | null;
  prep_minutes?: number | null;
  rating?: number | null;
  spice_level?: number | null;
  image_url?: string | null;
}

export interface Menu extends Restaurant {
  dishes: Dish[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  /** Variant/category + restaurant, so same-name lines stay distinct. */
  category?: string;
  variant_label?: string | null;
  restaurant_name?: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  image_url?: string | null;
}

export interface Cart {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export type OrderStatus =
  "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";

export interface Order {
  id: string;
  restaurantName: string;
  lines: { dishId: string; name: string; quantity: number; unitPrice: number }[];
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  status: OrderStatus;
  placedAt: string;
  etaMinutes: number;
}

export interface PreferenceMemory {
  favourite_dishes: { dish_id: string; name: string; times_ordered: number; quantity: number }[];
  favourite_cuisines: { cuisine: string; times_ordered: number }[];
  orders_considered: number;
  cleared_at: string | null;
}

export interface GroupMemberView {
  id: string;
  name: string;
  diet: Diet;
  allergens: string[];
  is_host: boolean;
}

export interface GroupView {
  code: string;
  you_are_host: boolean;
  status: "open" | "locked" | "placed";
  order_id: string | null;
  restaurant_id: string | null;
  restaurant_name: string | null;
  members: GroupMemberView[];
  items: {
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    added_by: string;
  }[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export interface DishSearchResult extends Dish {
  restaurant_name: string;
}

export interface Suggestions {
  bucket: "breakfast" | "lunch" | "snacks" | "dinner";
  weather: { label: string; condition: string } | null;
  dishes: DishSearchResult[];
}

export type AgentMode = "llm" | "rule-based" | "fallback";

export interface ToolCallLine {
  /** Client-side sequence id, for stable list keys. */
  id?: number;
  name: string;
  args: Record<string, unknown>;
}

export interface ChatMessage {
  id: number;
  role: "user" | "genie";
  text: string;
  toolCalls: ToolCallLine[];
  orderId?: string;
  /** Live tracking push (Phase 5 SSE), rendered as a status card. */
  trackingStatus?: OrderStatus;
}

export const EMPTY_CART: Cart = {
  restaurant_id: null,
  restaurant_name: null,
  items: [],
  subtotal: 0,
  delivery_fee: 0,
  tax: 0,
  total: 0,
};

export const DIET_LABELS: Record<Diet, string> = {
  jain: "Jain",
  veg: "Veg",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

export const ALLERGENS = [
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

export const CITIES = ["Chennai", "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune"] as const;

export function rupees(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}
