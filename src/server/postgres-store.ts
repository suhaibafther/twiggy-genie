import { Pool } from "pg";
import { z } from "zod";
import type { Store } from "./store.js";
import {
  type Cart,
  type ChatSession,
  type Confirmation,
  type GroupOrder,
  type Order,
  type PreferenceMemory,
  STANDARD_ALLERGENS,
  type User,
} from "./types.js";

/**
 * Postgres-backed Store (Phase 2), selected when DATABASE_URL is set.
 *
 * Schema: one table per thing we persist. Lookup keys (id, token,
 * user_id) are real columns; the rest of each object is JSONB. That is
 * a deliberate trade-off for a solo build: profiles, carts, orders and
 * sessions keep the exact TypeScript shapes from types.ts, rows are
 * validated with zod on the way out, and per-user isolation is a
 * WHERE user_id = $1 away. Normalising order lines into their own
 * table would be the next step if we needed SQL reporting over them.
 *
 * Boot is idempotent: init() runs CREATE TABLE IF NOT EXISTS, so a
 * fresh hosted database and every restart take the same path. There
 * is no migration framework; schema changes would be added here as
 * new idempotent statements.
 *
 * Tests run this exact SQL against pg-mem (in-process Postgres
 * emulation) because no local Postgres/Docker is available here. That
 * proves the SQL and restart logic, not a real hosted provider.
 */

/** The slice of pg's Pool we use. Lets tests inject a pg-mem pool. */
export interface SqlPool {
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
  end(): Promise<void>;
}

/** Build a real pg pool from DATABASE_URL. Connection is lazy. */
export function postgresPoolFromUrl(url: string): SqlPool {
  // Hosted Postgres (Render/Neon-style) usually wants TLS. Honour an
  // explicit sslmode=require in the URL; the connection stays
  // encrypted, but we do not verify the provider's certificate chain.
  const wantsSsl = /sslmode=require/i.test(url);
  const connectionString = url.replace(/([?&])sslmode=require&?/i, "$1").replace(/[?&]$/, "");
  const pool = new Pool({
    connectionString,
    ...(wantsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  return pool as unknown as SqlPool;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     token TEXT UNIQUE NOT NULL,
     profile JSONB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS carts (
     user_id TEXT PRIMARY KEY,
     cart JSONB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS confirmations (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL,
     data JSONB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS orders (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL,
     data JSONB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS chat_sessions (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL,
     data JSONB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS group_orders (
     id TEXT PRIMARY KEY,
     code TEXT UNIQUE NOT NULL,
     data JSONB NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS preference_memory (
     user_id TEXT PRIMARY KEY,
     data JSONB NOT NULL
   )`,
  "CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders (user_id)",
  "CREATE INDEX IF NOT EXISTS confirmations_user_id_idx ON confirmations (user_id)",
];

// Stored shapes, validated on read so a corrupt row fails loudly
// instead of poisoning the commerce core.
const dietSchema = z.enum(["jain", "veg", "eggetarian", "nonveg"]);
const userSchema = z.object({
  id: z.string(),
  profile: z.object({
    name: z.string(),
    address: z.string(),
    diet: dietSchema,
    allergens: z.array(z.enum(STANDARD_ALLERGENS)),
    city: z.string(),
    budget: z.number(),
  }),
});
const cartSchema = z.object({
  userId: z.string(),
  restaurantId: z.string().nullable(),
  items: z.array(z.object({ dishId: z.string(), quantity: z.number() })),
});
const confirmationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  cartHash: z.string(),
  total: z.number(),
  needsHighValueConfirm: z.boolean(),
  needsBudgetAck: z.boolean(),
  expiresAt: z.number(),
  used: z.boolean(),
});
const orderSchema = z.object({
  id: z.string(),
  userId: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  lines: z.array(
    z.object({ dishId: z.string(), name: z.string(), quantity: z.number(), unitPrice: z.number() }),
  ),
  subtotal: z.number(),
  deliveryFee: z.number(),
  tax: z.number(),
  total: z.number(),
  status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]),
  placedAt: z.string(),
  etaMinutes: z.number(),
});
const groupSchema = z.object({
  id: z.string(),
  code: z.string(),
  hostUserId: z.string(),
  members: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      diet: dietSchema,
      allergens: z.array(z.enum(STANDARD_ALLERGENS)),
      isHost: z.boolean(),
    }),
  ),
  restaurantId: z.string().nullable(),
  items: z.array(z.object({ dishId: z.string(), quantity: z.number(), addedBy: z.string() })),
  status: z.enum(["open", "locked", "placed"]),
  orderId: z.string().nullable(),
  createdAt: z.string(),
});
const memorySchema = z.object({ userId: z.string(), clearedAt: z.string().nullable() });
const dishSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  category: z.string(),
  price: z.number(),
  diet: dietSchema,
  allergens: z.array(z.enum(STANDARD_ALLERGENS)),
  description: z.string(),
});
const sessionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  pending: z
    .object({
      confirmationId: z.string(),
      total: z.number(),
      needsHighValue: z.boolean(),
      needsBudgetAck: z.boolean(),
      stage: z.enum(["awaiting_yes", "awaiting_second_yes"]),
    })
    .nullable(),
  clarifyOptions: z.array(dishSchema),
  clarifyQuantity: z.number(),
  lastDishId: z.string().nullable(),
  lastOrderId: z.string().nullable(),
  lastSeenAt: z.number(),
});

/** JSONB comes back parsed from pg; accept a string too, just in case. */
function jsonValue(value: unknown): unknown {
  return typeof value === "string" ? JSON.parse(value) : value;
}

export class PostgresStore implements Store {
  readonly kind = "postgres" as const;

  constructor(private pool: SqlPool) {}

  async init(): Promise<void> {
    for (const statement of SCHEMA) {
      await this.pool.query(statement);
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async saveUser(user: User, token: string): Promise<void> {
    await this.pool.query(
      `INSERT INTO users (id, token, profile) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (id) DO UPDATE SET token = EXCLUDED.token, profile = EXCLUDED.profile`,
      [user.id, token, JSON.stringify(user.profile)],
    );
  }

  private rowToUser(row: unknown): User {
    const parsed = z.object({ id: z.string(), profile: z.unknown() }).parse(row);
    return userSchema.parse({ id: parsed.id, profile: jsonValue(parsed.profile) });
  }

  async userByToken(token: string): Promise<User | undefined> {
    const { rows } = await this.pool.query("SELECT id, profile FROM users WHERE token = $1", [token]);
    return rows[0] ? this.rowToUser(rows[0]) : undefined;
  }

  async userById(id: string): Promise<User | undefined> {
    const { rows } = await this.pool.query("SELECT id, profile FROM users WHERE id = $1", [id]);
    return rows[0] ? this.rowToUser(rows[0]) : undefined;
  }

  async getCart(userId: string): Promise<Cart> {
    const { rows } = await this.pool.query("SELECT cart FROM carts WHERE user_id = $1", [userId]);
    if (!rows[0]) return { userId, restaurantId: null, items: [] };
    const row = z.object({ cart: z.unknown() }).parse(rows[0]);
    return cartSchema.parse(jsonValue(row.cart));
  }

  async saveCart(cart: Cart): Promise<void> {
    await this.pool.query(
      `INSERT INTO carts (user_id, cart) VALUES ($1, $2::jsonb)
       ON CONFLICT (user_id) DO UPDATE SET cart = EXCLUDED.cart`,
      [cart.userId, JSON.stringify(cart)],
    );
  }

  async saveConfirmation(confirmation: Confirmation): Promise<void> {
    await this.pool.query(
      `INSERT INTO confirmations (id, user_id, data) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [confirmation.id, confirmation.userId, JSON.stringify(confirmation)],
    );
  }

  async confirmationById(id: string): Promise<Confirmation | undefined> {
    const { rows } = await this.pool.query("SELECT data FROM confirmations WHERE id = $1", [id]);
    if (!rows[0]) return undefined;
    return confirmationSchema.parse(jsonValue(z.object({ data: z.unknown() }).parse(rows[0]).data));
  }

  async saveOrder(order: Order): Promise<void> {
    await this.pool.query(
      `INSERT INTO orders (id, user_id, data) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [order.id, order.userId, JSON.stringify(order)],
    );
  }

  async orderById(id: string): Promise<Order | undefined> {
    const { rows } = await this.pool.query("SELECT data FROM orders WHERE id = $1", [id]);
    if (!rows[0]) return undefined;
    return orderSchema.parse(jsonValue(z.object({ data: z.unknown() }).parse(rows[0]).data));
  }

  async ordersForUser(userId: string): Promise<Order[]> {
    const { rows } = await this.pool.query("SELECT data FROM orders WHERE user_id = $1", [userId]);
    return rows.map((row) => orderSchema.parse(jsonValue(z.object({ data: z.unknown() }).parse(row).data)));
  }

  async saveGroup(group: GroupOrder): Promise<void> {
    await this.pool.query(
      `INSERT INTO group_orders (id, code, data) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [group.id, group.code, JSON.stringify(group)],
    );
  }

  async groupByCode(code: string): Promise<GroupOrder | undefined> {
    const { rows } = await this.pool.query("SELECT data FROM group_orders WHERE code = $1", [code]);
    if (!rows[0]) return undefined;
    return groupSchema.parse(jsonValue(z.object({ data: z.unknown() }).parse(rows[0]).data));
  }

  async getMemory(userId: string): Promise<PreferenceMemory | undefined> {
    const { rows } = await this.pool.query("SELECT data FROM preference_memory WHERE user_id = $1", [userId]);
    if (!rows[0]) return undefined;
    return memorySchema.parse(jsonValue(z.object({ data: z.unknown() }).parse(rows[0]).data));
  }

  async saveMemory(memory: PreferenceMemory): Promise<void> {
    await this.pool.query(
      `INSERT INTO preference_memory (user_id, data) VALUES ($1, $2::jsonb)
       ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data`,
      [memory.userId, JSON.stringify(memory)],
    );
  }

  async saveSession(session: ChatSession): Promise<void> {
    await this.pool.query(
      `INSERT INTO chat_sessions (id, user_id, data) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [session.id, session.userId, JSON.stringify(session)],
    );
  }

  async sessionById(id: string): Promise<ChatSession | undefined> {
    const { rows } = await this.pool.query("SELECT data FROM chat_sessions WHERE id = $1", [id]);
    if (!rows[0]) return undefined;
    return sessionSchema.parse(jsonValue(z.object({ data: z.unknown() }).parse(rows[0]).data));
  }

  async deleteSession(id: string): Promise<void> {
    await this.pool.query("DELETE FROM chat_sessions WHERE id = $1", [id]);
  }
}
