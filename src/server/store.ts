import type { Cart, Confirmation, Order, User } from "./types.js";

/**
 * Storage behind an interface.
 *
 * Phase 1 uses memory. Phase 2 swaps in hosted Postgres behind this
 * same interface so users, tokens, carts and orders survive restarts.
 * The commerce core only ever talks to this interface.
 */
export interface Store {
  saveUser(user: User, token: string): void;
  userByToken(token: string): User | undefined;
  userById(id: string): User | undefined;
  getCart(userId: string): Cart;
  saveCart(cart: Cart): void;
  saveConfirmation(confirmation: Confirmation): void;
  confirmationById(id: string): Confirmation | undefined;
  saveOrder(order: Order): void;
  orderById(id: string): Order | undefined;
  ordersForUser(userId: string): Order[];
}

export class MemoryStore implements Store {
  private users = new Map<string, User>();
  private tokens = new Map<string, string>(); // token -> userId
  private carts = new Map<string, Cart>();
  private confirmations = new Map<string, Confirmation>();
  private orders = new Map<string, Order>();

  saveUser(user: User, token: string): void {
    this.users.set(user.id, user);
    this.tokens.set(token, user.id);
  }

  userByToken(token: string): User | undefined {
    const id = this.tokens.get(token);
    return id ? this.users.get(id) : undefined;
  }

  userById(id: string): User | undefined {
    return this.users.get(id);
  }

  getCart(userId: string): Cart {
    let cart = this.carts.get(userId);
    if (!cart) {
      cart = { userId, restaurantId: null, items: [] };
      this.carts.set(userId, cart);
    }
    return cart;
  }

  saveCart(cart: Cart): void {
    this.carts.set(cart.userId, cart);
  }

  saveConfirmation(confirmation: Confirmation): void {
    this.confirmations.set(confirmation.id, confirmation);
  }

  confirmationById(id: string): Confirmation | undefined {
    return this.confirmations.get(id);
  }

  saveOrder(order: Order): void {
    this.orders.set(order.id, order);
  }

  orderById(id: string): Order | undefined {
    return this.orders.get(id);
  }

  ordersForUser(userId: string): Order[] {
    return [...this.orders.values()].filter((o) => o.userId === userId);
  }
}
