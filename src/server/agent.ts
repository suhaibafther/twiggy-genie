import { randomUUID } from "node:crypto";
import type { Commerce } from "./commerce.js";
import { runTool } from "./tools.js";
import type { Dish, User } from "./types.js";

/**
 * Genie, the rule-based chat agent (Phase 1).
 *
 * The safety rules that matter most live here, in code:
 * - A pending confirmation id is kept in server session state, never
 *   handed to a model to reuse.
 * - An order can only be placed when a LATER user message is a clear,
 *   complete yes to that exact preview. Previewing and placing in the
 *   same turn is structurally impossible: the place branch only runs
 *   when a preview already existed at the start of the turn.
 * - confirm_high_value / acknowledge_budget are set by this code after
 *   a second separate user confirmation, never by the model or by
 *   anything typed in a message.
 * Phase 3 adds a Gemini agent behind the same session rules.
 */

export type AgentEvent =
  { type: "tool_call"; name: string; args: Record<string, unknown> } | { type: "text"; text: string };

export interface AgentReply {
  sessionId: string;
  reply: string;
  toolCalls: { name: string; args: Record<string, unknown> }[];
  cart: ReturnType<Commerce["viewCart"]>;
  orderId?: string;
  sessionExpired: boolean;
}

interface PendingPreview {
  confirmationId: string;
  total: number;
  needsHighValue: boolean;
  needsBudgetAck: boolean;
  stage: "awaiting_yes" | "awaiting_second_yes";
}

interface Session {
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
 * Tracks actions already executed in a turn. If a primary agent (the
 * Phase 3 LLM) fails halfway, the fallback runs through the same
 * executor, so an action that already ran is never repeated.
 */
export class TurnExecutor {
  private executed = new Set<string>();

  async run<T>(key: string, action: () => T | Promise<T>): Promise<{ skipped: boolean; value?: T }> {
    if (this.executed.has(key)) return { skipped: true };
    const value = await action();
    this.executed.add(key);
    return { skipped: false, value };
  }

  hasRun(key: string): boolean {
    return this.executed.has(key);
  }
}

export async function runWithFallback<T>(
  executor: TurnExecutor,
  primary: (executor: TurnExecutor) => Promise<T>,
  fallback: (executor: TurnExecutor) => Promise<T>,
): Promise<T> {
  try {
    return await primary(executor);
  } catch {
    return fallback(executor);
  }
}

const CLEAR_YES =
  /^(yes|yeah|yep|yup|confirm|confirmed|place it|place the order|go ahead|ok|okay|sure|please do|do it)( please)?[.!]?$/;
const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

export function isClearYes(message: string): boolean {
  return CLEAR_YES.test(message.trim().toLowerCase());
}

export class GenieAgent {
  private sessions = new Map<string, Session>();
  private sessionTtlMs: number;

  constructor(
    private commerce: Commerce,
    options: { sessionTtlMs?: number } = {},
  ) {
    this.sessionTtlMs = options.sessionTtlMs ?? 30 * 60 * 1000;
  }

  expireSessionForTest(sessionId: string): void {
    const s = this.sessions.get(sessionId);
    if (s) s.lastSeenAt = Date.now() - this.sessionTtlMs - 1000;
  }

  private newSession(user: User): Session {
    const session: Session = {
      id: `sess_${randomUUID().slice(0, 12)}`,
      userId: user.id,
      pending: null,
      clarifyOptions: [],
      clarifyQuantity: 1,
      lastDishId: null,
      lastOrderId: null,
      lastSeenAt: Date.now(),
    };
    this.sessions.set(session.id, session);
    return session;
  }

  async handle(input: {
    sessionId?: string;
    user: User;
    message: string;
    emit?: (event: AgentEvent) => void;
  }): Promise<AgentReply> {
    const { user, message } = input;
    const emit = input.emit ?? (() => {});
    const toolCalls: AgentReply["toolCalls"] = [];
    const executor = new TurnExecutor();

    let session: Session | undefined;
    let sessionExpired = false;
    if (input.sessionId) {
      const found = this.sessions.get(input.sessionId);
      if (found && found.userId === user.id && Date.now() - found.lastSeenAt <= this.sessionTtlMs) {
        session = found;
      } else {
        // Expired or unknown session: say so and start fresh. Any
        // pending preview from the old session is gone with it, so a
        // stray "yes" can never place an order.
        sessionExpired = true;
        if (found) this.sessions.delete(found.id);
      }
    }
    if (!session) session = this.newSession(user);
    session.lastSeenAt = Date.now();

    const pendingAtTurnStart = session.pending;
    const text = message.trim().toLowerCase();

    const callTool = async (name: string, args: Record<string, unknown>) => {
      const key = `${name}:${JSON.stringify(args)}`;
      const { value } = await executor.run(key, () => {
        emit({ type: "tool_call", name, args });
        toolCalls.push({ name, args });
        return runTool(this.commerce, user, name, args);
      });
      return value ?? { ok: false as const, error: "That action already ran this turn.", code: "duplicate" };
    };

    let reply = "";
    let orderId: string | undefined;

    const finish = (): AgentReply => {
      const full = sessionExpired ? `Your previous session expired, so I started a new one. ${reply}` : reply;
      // Stream reply text in small chunks as it "arrives".
      for (const chunk of full.match(/[^.!?]+[.!?]*\s*/g) ?? [full]) {
        if (chunk) emit({ type: "text", text: chunk });
      }
      const out: AgentReply = {
        sessionId: session.id,
        reply: full,
        toolCalls,
        cart: this.commerce.viewCart(user),
        sessionExpired,
      };
      if (orderId) out.orderId = orderId;
      return out;
    };

    // --- Confirmation flow: only a later, clear, complete yes counts.
    if (pendingAtTurnStart && isClearYes(text)) {
      const pending = pendingAtTurnStart;
      const needsSecond = pending.needsHighValue || pending.needsBudgetAck;
      if (needsSecond && pending.stage === "awaiting_yes") {
        pending.stage = "awaiting_second_yes";
        const reasons: string[] = [];
        if (pending.needsHighValue) reasons.push("it is above ₹2,000");
        if (pending.needsBudgetAck) reasons.push(`it is above your budget of ₹${user.profile.budget}`);
        reply = `Just to be sure: this order is ₹${pending.total} and ${reasons.join(" and ")}. Say a clear "yes" once more if you still want me to place it.`;
        return finish();
      }
      // Flags come from session state after the user's second yes,
      // never from the message or a model.
      const result = await callTool("place_order", {
        confirmation_id: pending.confirmationId,
        ...(pending.needsHighValue ? { confirm_high_value: true } : {}),
        ...(pending.needsBudgetAck ? { acknowledge_budget: true } : {}),
      });
      session.pending = null;
      if (result.ok) {
        const order = result.result as {
          id: string;
          total: number;
          etaMinutes: number;
          restaurantName: string;
        };
        orderId = order.id;
        session.lastOrderId = order.id;
        reply = `Order placed from ${order.restaurantName}. Order ${order.id}, total ₹${order.total}, arriving in about ${order.etaMinutes} minutes. Say "track" any time to check on it.`;
      } else {
        reply = `I could not place that order: ${result.error} Say "checkout" to preview again.`;
      }
      return finish();
    }

    // A question about the preview never orders, and keeps the preview.
    if (pendingAtTurnStart && (text.includes("?") || /^(how much|what|why|when)\b/.test(text))) {
      const cart = this.commerce.viewCart(user);
      reply = `Your preview total is ₹${pendingAtTurnStart.total} (${cart.items
        .map((i) => `${i.quantity} × ${i.name}`)
        .join(", ")}). Nothing is ordered yet. Say a clear "yes" to place it, or tell me what to change.`;
      return finish();
    }

    // Any edit cancels the pending preview: the user must see a fresh
    // preview and confirm that exact cart.
    const isEdit =
      /\b(add|remove|make it|change|instead|but)\b/.test(text) && !/^(search|show|find)\b/.test(text);
    if (pendingAtTurnStart && isEdit) {
      session.pending = null;
    }

    // --- Clarifying-question answer by number.
    if (session.clarifyOptions.length > 0 && /^[1-9]$/.test(text)) {
      const dish = session.clarifyOptions[Number(text) - 1];
      session.clarifyOptions = [];
      if (dish) {
        reply = await this.addDish(session, dish, session.clarifyQuantity, callTool);
        return finish();
      }
    }

    // --- Quantity edits.
    const qtyReply = await this.handleQuantityEdit(user, text, callTool);
    if (qtyReply !== null) {
      reply = qtyReply;
      return finish();
    }

    // --- Checkout / preview. Never places in the same turn.
    if (
      /\b(checkout|preview|place (the )?order|order now|confirm order)\b/.test(text) &&
      !/\badd\b/.test(text)
    ) {
      reply = await this.preview(session, callTool);
      return finish();
    }

    // --- Add a dish (possibly "add X and checkout" in one message:
    // we add and preview, but still wait for a later yes).
    const addMatch = text.match(
      /^(?:please )?(?:add|order|get|i want|i'd like|give me)?\s*(?:(\d+|one|two|three|four|five|six)\s+)?(.+?)(?:\s+to (?:my )?cart)?(?:\s+and\s+(?:checkout|place.*|order.*))?[.!]?$/,
    );
    const looksLikeAdd =
      /^(add|order|get|i want|i'd like|give me)\b/.test(text) ||
      /^\d+\s+/.test(text) ||
      this.commerce.findDishes(user, text.replace(/[.!?]+$/, "")).length > 0;
    if (
      addMatch &&
      looksLikeAdd &&
      !/^(search|show|find|track|cancel|view|what|how|hi|hello|hey)\b/.test(text)
    ) {
      const qty = addMatch[1] ? (NUMBER_WORDS[addMatch[1]] ?? Number(addMatch[1])) : 1;
      const query = (addMatch[2] ?? "").replace(/\s+and\s+.*$/, "").trim();
      reply = await this.addByQuery(user, session, query, qty, callTool);
      if (/\b(checkout|place|order now)\b/.test(text) && reply.startsWith("Added")) {
        const preview = await this.preview(session, callTool);
        reply = `${reply} ${preview}`;
      }
      return finish();
    }

    // --- Search / menu / cart / track / cancel.
    if (/^(search|show|find|any|what restaurants)/.test(text) || /\brestaurants?\b/.test(text)) {
      const cuisine = ["south indian", "north indian", "chinese", "italian", "biryani", "seafood"].find((c) =>
        text.includes(c),
      );
      const result = await callTool("search_restaurants", {
        ...(cuisine ? { cuisine } : {}),
        ...(text.includes("veg") ? { veg_only: true } : {}),
        limit: 5,
      });
      if (result.ok) {
        const list = (
          result.result as {
            restaurants: { name: string; rating: number; eta_minutes: number; is_open: boolean }[];
          }
        ).restaurants;
        reply =
          list.length === 0
            ? `I could not find matching restaurants in ${user.profile.city}.`
            : `Here are some options in ${user.profile.city}: ${list
                .map((r) => `${r.name} (${r.rating}★, ~${r.eta_minutes} min${r.is_open ? "" : ", closed"})`)
                .join("; ")}. Tell me a dish and I'll add it.`;
      } else {
        reply = result.error;
      }
      return finish();
    }

    if (/\b(cart|basket)\b/.test(text)) {
      const result = await callTool("view_cart", {});
      if (result.ok) {
        const cart = result.result as ReturnType<Commerce["viewCart"]>;
        reply =
          cart.items.length === 0
            ? 'Your cart is empty. Tell me a dish, like "add masala dosa".'
            : `Your cart from ${cart.restaurant_name}: ${cart.items
                .map((i) => `${i.quantity} × ${i.name}`)
                .join(", ")}. Total ₹${cart.total} including fees and tax. Say "checkout" to preview.`;
      } else reply = result.error;
      return finish();
    }

    if (/\b(track|where.*order|order status)\b/.test(text)) {
      if (!session.lastOrderId) {
        reply = 'You have no order in this session yet. Add a dish and say "checkout" when ready.';
        return finish();
      }
      const result = await callTool("track_order", { order_id: session.lastOrderId });
      reply = result.ok
        ? `Order ${session.lastOrderId} is ${(result.result as { status: string }).status.replaceAll("_", " ")}.`
        : result.error;
      return finish();
    }

    if (/\bcancel\b/.test(text) && session.lastOrderId) {
      const result = await callTool("cancel_order", { order_id: session.lastOrderId });
      reply = result.ok ? `Order ${session.lastOrderId} is cancelled.` : result.error;
      return finish();
    }

    if (/^(hi|hello|hey|namaste)\b/.test(text)) {
      reply = `Hi! I can search restaurants in ${user.profile.city}, add dishes respecting your ${user.profile.diet} diet${user.profile.allergens.length ? ` and ${user.profile.allergens.join(", ")} allergy` : ""}, and order after you confirm a preview. Try "add masala dosa".`;
      return finish();
    }

    reply =
      'I can help with that. Try "show restaurants", "add masala dosa", "view cart", or "checkout" — and I will always show a preview and wait for your clear yes before ordering.';
    return finish();
  }

  private async addDish(
    session: Session,
    dish: Dish,
    quantity: number,
    callTool: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ ok: boolean; result?: unknown; error?: string }>,
  ): Promise<string> {
    const result = await callTool("add_to_cart", { dish_id: dish.id, quantity });
    if (!result.ok) return result.error ?? "I could not add that dish.";
    session.lastDishId = dish.id;
    const cart = result.result as ReturnType<Commerce["viewCart"]>;
    const restaurant = this.commerce.restaurantById(dish.restaurantId);
    return `Added ${quantity} × ${dish.name} from ${restaurant.name}. Cart total ₹${cart.total}. Say "checkout" to preview your order.`;
  }

  private async addByQuery(
    user: User,
    session: Session,
    query: string,
    quantity: number,
    callTool: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ ok: boolean; result?: unknown; error?: string }>,
  ): Promise<string> {
    const cart = this.commerce.viewCart(user);
    let candidates = this.commerce.findDishes(user, query);
    if (cart.restaurant_id) {
      const sameRestaurant = candidates.filter((d) => d.restaurantId === cart.restaurant_id);
      if (sameRestaurant.length > 0) candidates = sameRestaurant;
    }
    if (candidates.length === 0) {
      return `I could not find "${query}" on menus in ${user.profile.city}. Try "show restaurants" or another dish name.`;
    }
    const exact = candidates.filter((d) => d.name.toLowerCase() === query.toLowerCase());
    const pool = exact.length > 0 ? exact : candidates;
    // First dish per name wins: candidates are already ranked best-first,
    // and a Map built from pairs would keep the last (worst) instead.
    const byName = new Map<string, Dish>();
    for (const d of pool) if (!byName.has(d.name)) byName.set(d.name, d);
    const distinctNames = [...byName.values()];
    if (exact.length === 0 && distinctNames.length > 1) {
      // Exactly one clarifying question when ambiguous.
      session.clarifyOptions = distinctNames.slice(0, 4);
      session.clarifyQuantity = quantity;
      return `Which one did you mean? ${session.clarifyOptions
        .map((d, i) => `${i + 1}. ${d.name} (₹${d.price})`)
        .join("  ")} Reply with a number.`;
    }
    const dish = pool[0] as Dish;
    return this.addDish(session, dish, quantity, callTool);
  }

  private async handleQuantityEdit(
    user: User,
    text: string,
    callTool: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ ok: boolean; result?: unknown; error?: string }>,
  ): Promise<string | null> {
    const cart = this.commerce.viewCart(user);
    const lastItem = cart.items[cart.items.length - 1];

    const makeIt = text.match(/\bmake it (\d+|one|two|three|four|five|six)\b/);
    const addMore = /\b(add )?(one|1) more\b/.test(text) || text === "one more";
    const removeOne = /\bremove (one|1)\b/.test(text);
    const removeDish = text.match(/^(?:ok but |but )?remove (?:the )?(.+?)[.!]?$/);

    if (makeIt && lastItem) {
      const qty = NUMBER_WORDS[makeIt[1] as string] ?? Number(makeIt[1]);
      const view = this.commerce.setQuantity(user, lastItem.dish_id, qty);
      emitQuantity(callTool);
      return `Updated ${lastItem.name} to ${qty}. Cart total ₹${view.total}. Say "checkout" to preview.`;
    }
    if (addMore && lastItem) {
      const view = this.commerce.setQuantity(user, lastItem.dish_id, lastItem.quantity + 1);
      emitQuantity(callTool);
      return `Added one more ${lastItem.name} — now ${lastItem.quantity + 1}. Cart total ₹${view.total}. Say "checkout" to preview.`;
    }
    if (removeOne && lastItem) {
      const view = this.commerce.setQuantity(user, lastItem.dish_id, lastItem.quantity - 1);
      emitQuantity(callTool);
      return `Removed one ${lastItem.name}. Cart total ₹${view.total}. Say "checkout" to preview.`;
    }
    if (removeDish && !removeOne) {
      const query = (removeDish[1] ?? "").trim();
      const item = cart.items.find((i) => i.name.toLowerCase().includes(query));
      if (item) {
        const view = this.commerce.setQuantity(user, item.dish_id, 0);
        emitQuantity(callTool);
        return view.items.length === 0
          ? `Removed ${item.name}. Your cart is now empty — nothing is ordered.`
          : `Removed ${item.name}. Cart total ₹${view.total}. Say "checkout" to preview.`;
      }
      if (/\bremove\b/.test(text)) return `I could not find "${query}" in your cart, so nothing changed.`;
    }
    return null;
  }

  private async preview(
    session: Session,
    callTool: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<{ ok: boolean; result?: unknown; error?: string }>,
  ): Promise<string> {
    const result = await callTool("preview_order", {});
    if (!result.ok) return result.error ?? "I could not preview that order.";
    const p = result.result as {
      confirmation_id: string;
      total: number;
      needs_high_value_confirm: boolean;
      needs_budget_ack: boolean;
      restaurant_name: string;
      items: { quantity: number; name: string }[];
    };
    session.pending = {
      confirmationId: p.confirmation_id,
      total: p.total,
      needsHighValue: p.needs_high_value_confirm,
      needsBudgetAck: p.needs_budget_ack,
      stage: "awaiting_yes",
    };
    const second = p.needs_high_value_confirm || p.needs_budget_ack;
    return `Preview from ${p.restaurant_name}: ${p.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}. Total ₹${p.total} including fees and tax.${second ? " This is above a limit, so I will ask you to confirm twice." : ""} Reply with a clear "yes" to place this exact order, or tell me what to change.`;
  }
}

function emitQuantity(callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>): void {
  // Quantity edits go through the commerce core directly; record the
  // action in the tool trace so the UI can show what happened.
  void callTool("view_cart", {});
}
