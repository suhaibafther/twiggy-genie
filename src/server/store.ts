import { PostgresStore, postgresPoolFromUrl } from "./postgres-store.js";
import type { Cart, ChatSession, Confirmation, GroupOrder, Order, PreferenceMemory, User } from "./types.js";

/**
 * Storage behind an interface.
 *
 * Phase 2: the interface is async because Postgres is async. Memory is
 * the default for local runs and tests; when DATABASE_URL is set the
 * Postgres store is used, so users, tokens, carts, confirmations,
 * orders and chat sessions survive restarts. The commerce core only
 * ever talks to this interface and holds every ordering rule; stores
 * just persist what they are given.
 */
export interface Store {
  readonly kind: "memory" | "postgres";
  /** Create schema if needed. Idempotent; safe on every boot. */
  init(): Promise<void>;
  close(): Promise<void>;
  saveUser(user: User, token: string): Promise<void>;
  userByToken(token: string): Promise<User | undefined>;
  userById(id: string): Promise<User | undefined>;
  getCart(userId: string): Promise<Cart>;
  saveCart(cart: Cart): Promise<void>;
  saveConfirmation(confirmation: Confirmation): Promise<void>;
  confirmationById(id: string): Promise<Confirmation | undefined>;
  saveOrder(order: Order): Promise<void>;
  orderById(id: string): Promise<Order | undefined>;
  ordersForUser(userId: string): Promise<Order[]>;
  saveGroup(group: GroupOrder): Promise<void>;
  groupByCode(code: string): Promise<GroupOrder | undefined>;
  getMemory(userId: string): Promise<PreferenceMemory | undefined>;
  saveMemory(memory: PreferenceMemory): Promise<void>;
  saveSession(session: ChatSession): Promise<void>;
  sessionById(id: string): Promise<ChatSession | undefined>;
  deleteSession(id: string): Promise<void>;
}

/** Pick the store from the environment: Postgres iff DATABASE_URL is set. */
export function createStore(env: NodeJS.ProcessEnv = process.env): Store {
  const url = env.DATABASE_URL?.trim();
  if (url) return new PostgresStore(postgresPoolFromUrl(url));
  return new MemoryStore();
}

export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private users = new Map<string, User>();
  private tokens = new Map<string, string>(); // token -> userId
  private carts = new Map<string, Cart>();
  private confirmations = new Map<string, Confirmation>();
  private orders = new Map<string, Order>();
  private sessions = new Map<string, ChatSession>();
  private memories = new Map<string, PreferenceMemory>();
  private groups = new Map<string, GroupOrder>();

  async init(): Promise<void> {}
  async close(): Promise<void> {}

  async saveUser(user: User, token: string): Promise<void> {
    this.users.set(user.id, user);
    this.tokens.set(token, user.id);
  }

  async userByToken(token: string): Promise<User | undefined> {
    const id = this.tokens.get(token);
    return id ? this.users.get(id) : undefined;
  }

  async userById(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getCart(userId: string): Promise<Cart> {
    let cart = this.carts.get(userId);
    if (!cart) {
      cart = { userId, restaurantId: null, items: [] };
      this.carts.set(userId, cart);
    }
    return cart;
  }

  async saveCart(cart: Cart): Promise<void> {
    this.carts.set(cart.userId, cart);
  }

  async saveConfirmation(confirmation: Confirmation): Promise<void> {
    this.confirmations.set(confirmation.id, confirmation);
  }

  async confirmationById(id: string): Promise<Confirmation | undefined> {
    return this.confirmations.get(id);
  }

  async saveOrder(order: Order): Promise<void> {
    this.orders.set(order.id, order);
  }

  async orderById(id: string): Promise<Order | undefined> {
    return this.orders.get(id);
  }

  async ordersForUser(userId: string): Promise<Order[]> {
    return [...this.orders.values()].filter((o) => o.userId === userId);
  }

  async saveGroup(group: GroupOrder): Promise<void> {
    this.groups.set(group.id, group);
  }

  async groupByCode(code: string): Promise<GroupOrder | undefined> {
    return [...this.groups.values()].find((g) => g.code === code);
  }

  async getMemory(userId: string): Promise<PreferenceMemory | undefined> {
    return this.memories.get(userId);
  }

  async saveMemory(memory: PreferenceMemory): Promise<void> {
    this.memories.set(memory.userId, memory);
  }

  async saveSession(session: ChatSession): Promise<void> {
    this.sessions.set(session.id, session);
  }

  async sessionById(id: string): Promise<ChatSession | undefined> {
    return this.sessions.get(id);
  }

  async deleteSession(id: string): Promise<void> {
    this.sessions.delete(id);
  }
}
