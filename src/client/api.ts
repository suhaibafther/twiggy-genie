import type {
  AgentMode,
  Cart,
  DishSearchResult,
  GroupView,
  Menu,
  Order,
  PreferenceMemory,
  Profile,
  Restaurant,
  Suggestions,
  ToolCallLine,
} from "./types";

/** Thin fetch wrapper. Every rule (guardrails, totals, confirmation)
 * is enforced server-side; errors carry the server's plain message. */

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(token: string | null, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status}).`);
  return body;
}

export function createSession(profile: Partial<Profile>): Promise<{ token: string; profile: Profile }> {
  return request(null, "/api/session", { method: "POST", body: JSON.stringify(profile) });
}

export function getProfile(token: string): Promise<{ profile: Profile }> {
  return request(token, "/api/profile");
}

export function saveProfile(token: string, profile: Profile): Promise<{ profile: Profile }> {
  return request(token, "/api/profile", { method: "PUT", body: JSON.stringify(profile) });
}

export interface RestaurantFilters {
  query?: string;
  cuisine?: string;
  vegOnly?: boolean;
  maxPriceForTwo?: number;
  minRating?: number;
}

export async function searchRestaurants(token: string, filters: RestaurantFilters): Promise<Restaurant[]> {
  const params = new URLSearchParams({ limit: "30" });
  if (filters.query) params.set("query", filters.query);
  if (filters.cuisine) params.set("cuisine", filters.cuisine);
  if (filters.vegOnly) params.set("veg_only", "true");
  if (filters.maxPriceForTwo) params.set("max_price_for_two", String(filters.maxPriceForTwo));
  if (filters.minRating) params.set("min_rating", String(filters.minRating));
  const body = await request<{ restaurants: Restaurant[] }>(token, `/api/restaurants?${params}`);
  return body.restaurants;
}

export function getMenu(token: string, restaurantId: string): Promise<Menu> {
  return request(token, `/api/restaurants/${encodeURIComponent(restaurantId)}/menu`);
}

export function getCart(token: string): Promise<Cart> {
  return request(token, "/api/cart");
}

export function addToCart(token: string, dishId: string, quantity = 1): Promise<Cart> {
  return request(token, "/api/cart/items", {
    method: "POST",
    body: JSON.stringify({ dish_id: dishId, quantity }),
  });
}

export function setQuantity(token: string, dishId: string, quantity: number): Promise<Cart> {
  return request(token, "/api/cart/quantity", {
    method: "POST",
    body: JSON.stringify({ dish_id: dishId, quantity }),
  });
}

export function clearCart(token: string): Promise<Cart> {
  return request(token, "/api/cart/clear", { method: "POST", body: "{}" });
}

export async function listOrders(token: string): Promise<Order[]> {
  const body = await request<{ orders: Order[] }>(token, "/api/orders");
  return body.orders;
}

export function trackOrder(token: string, orderId: string): Promise<Order> {
  return request(token, `/api/orders/${encodeURIComponent(orderId)}`);
}

export function cancelOrder(token: string, orderId: string): Promise<Order> {
  return request(token, `/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    body: "{}",
  });
}

/**
 * Subscribe to live order-status pushes (SSE read via fetch so the
 * bearer token stays in a header). Calls onOrder for the current
 * status immediately, then on every transition. Returns an
 * unsubscribe function; onError fires if the stream drops early so
 * the caller can fall back to polling.
 */
export function subscribeOrderEvents(
  token: string,
  orderId: string,
  onOrder: (order: Order) => void,
  onError: () => void,
): () => void {
  const controller = new AbortController();
  let closed = false;
  void (async () => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/events`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new ApiError(res.status, "Live tracking unavailable.");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let split = buffer.indexOf("\n\n");
        while (split >= 0) {
          const block = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          const dataLine = /^data: (.+)$/m.exec(block)?.[1];
          if (dataLine) onOrder(JSON.parse(dataLine) as Order);
          split = buffer.indexOf("\n\n");
        }
      }
      if (!closed) onError();
    } catch {
      if (!closed) onError();
    }
  })();
  return () => {
    closed = true;
    controller.abort();
  };
}

export function getMemory(token: string): Promise<PreferenceMemory> {
  return request(token, "/api/memory");
}

export function clearMemory(token: string): Promise<PreferenceMemory> {
  return request(token, "/api/memory", { method: "DELETE" });
}

export function createGroup(token: string): Promise<GroupView> {
  return request(token, "/api/groups", { method: "POST", body: "{}" });
}

export function getGroup(token: string | null, code: string): Promise<GroupView> {
  return request(token, `/api/groups/${encodeURIComponent(code)}`);
}

export function joinGroup(
  code: string,
  input: { name: string; diet: string; allergens: string[] },
): Promise<{ member_id: string; group: GroupView }> {
  return request(null, `/api/groups/${encodeURIComponent(code)}/join`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function addGroupItem(
  token: string | null,
  code: string,
  memberId: string | null,
  dishId: string,
): Promise<GroupView> {
  return request(token, `/api/groups/${encodeURIComponent(code)}/items`, {
    method: "POST",
    body: JSON.stringify({ dish_id: dishId, quantity: 1, ...(memberId ? { member_id: memberId } : {}) }),
  });
}

export function setGroupQuantity(
  token: string | null,
  code: string,
  memberId: string | null,
  dishId: string,
  quantity: number,
): Promise<GroupView> {
  return request(token, `/api/groups/${encodeURIComponent(code)}/items/quantity`, {
    method: "POST",
    body: JSON.stringify({ dish_id: dishId, quantity, ...(memberId ? { member_id: memberId } : {}) }),
  });
}

export interface GroupPreview {
  preview: {
    confirmation_id: string;
    total: number;
    needs_high_value_confirm: boolean;
    needs_budget_ack: boolean;
    restaurant_name: string;
  };
  group: GroupView;
}

export function previewGroup(token: string, code: string): Promise<GroupPreview> {
  return request(token, `/api/groups/${encodeURIComponent(code)}/preview`, {
    method: "POST",
    body: "{}",
  });
}

export function reopenGroup(token: string, code: string): Promise<GroupView> {
  return request(token, `/api/groups/${encodeURIComponent(code)}/reopen`, {
    method: "POST",
    body: "{}",
  });
}

export function placeGroup(
  token: string,
  code: string,
  confirmationId: string,
  flags: { confirmHighValue: boolean; acknowledgeBudget: boolean },
): Promise<{ order: Order; group: GroupView }> {
  return request(token, `/api/groups/${encodeURIComponent(code)}/place`, {
    method: "POST",
    body: JSON.stringify({
      confirmation_id: confirmationId,
      ...(flags.confirmHighValue ? { confirm_high_value: true } : {}),
      ...(flags.acknowledgeBudget ? { acknowledge_budget: true } : {}),
    }),
  });
}

export async function searchDishes(token: string, query: string): Promise<DishSearchResult[]> {
  const body = await request<{ dishes: DishSearchResult[] }>(
    token,
    `/api/dishes/search?q=${encodeURIComponent(query)}`,
  );
  return body.dishes;
}

export function getSuggestions(token: string): Promise<Suggestions> {
  return request(token, "/api/suggestions");
}

export interface ChatHandlers {
  onMode: (mode: AgentMode) => void;
  onToolCall: (call: ToolCallLine) => void;
  onText: (text: string) => void;
}

export interface ChatDone {
  session_id?: string;
  reply?: string;
  cart?: Cart;
  mode?: AgentMode;
  order_id?: string;
  session_expired?: boolean;
}

/**
 * POST /api/chat and read the SSE stream: mode, tool_call and text
 * events as they arrive, then done with cart/session/order.
 */
export async function streamChat(
  token: string,
  sessionId: string | null,
  message: string,
  handlers: ChatHandlers,
): Promise<ChatDone> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, token, ...(sessionId ? { session_id: sessionId } : {}) }),
  });
  if (!res.ok || !res.body) {
    // Surface the server's plain message (e.g. a stale token's 401)
    // instead of a generic blank failure, so the UI can recover.
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? "Chat is unavailable right now.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done: ChatDone = {};
  for (;;) {
    const { value, done: finished } = await reader.read();
    if (finished) break;
    buffer += decoder.decode(value, { stream: true });
    let split = buffer.indexOf("\n\n");
    while (split >= 0) {
      const block = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const dataLine = /^data: (.+)$/m.exec(block)?.[1];
      if (event && dataLine) {
        const data = JSON.parse(dataLine) as Record<string, unknown>;
        if (event === "mode") handlers.onMode(data.mode as AgentMode);
        else if (event === "tool_call")
          handlers.onToolCall({
            name: String(data.name),
            args: (data.args as Record<string, unknown>) ?? {},
          });
        else if (event === "text") handlers.onText(String(data.text ?? ""));
        else if (event === "done") done = data as ChatDone;
      }
      split = buffer.indexOf("\n\n");
    }
  }
  return done;
}
