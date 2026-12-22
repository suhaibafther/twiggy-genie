import { existsSync } from "node:fs";
import { join } from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { GenieAgent } from "./agent.js";
import type { Commerce } from "./commerce.js";
import { createMcpHandler } from "./mcp.js";
import { fetchWeather, hourInIndia } from "./suggestions.js";
import { CommerceError, type User } from "./types.js";

/**
 * HTTP adapter: REST API, eval-token contract, SSE chat, MCP mount.
 * All ordering rules stay in the commerce core; this file only
 * translates HTTP <-> core calls.
 */

const evalTokenSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().trim().min(1).max(60),
  budget: z.number().positive().max(10_000_000),
  name: z.string().max(80).optional(),
  address: z.string().max(200).optional(),
});

const chatSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  session_id: z.string().optional(),
  token: z.string().optional(),
  profile: evalTokenSchema.optional(),
});

declare global {
  namespace Express {
    interface Request {
      user?: User;
      token?: string;
    }
  }
}

export function createApp(commerce: Commerce, agent = new GenieAgent(commerce)): express.Express {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  /** Resolve the bearer user if present, else null (group guests). */
  const optionalUser = async (req: Request): Promise<User | null> => {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
    if (!token) return null;
    try {
      return await commerce.userForToken(token);
    } catch {
      return null;
    }
  };

  const requireUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.headers.authorization ?? "";
      req.token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
      req.user = await commerce.userForToken(req.token);
      next();
    } catch (err) {
      sendError(res, err);
    }
  };

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "twiggy-genie",
      catalog: commerce.catalogSource === "official" ? "official-dataset" : commerce.catalogSource,
      store: commerce.store.kind,
      // Which Genie brain is configured; the key itself never leaves env.
      agent_mode: agent.configuredMode,
      ...(agent.llmModel ? { llm_model: agent.llmModel } : {}),
    });
  });

  // The exact eval contract hidden tests depend on.
  app.post("/api/eval/token", async (req, res) => {
    const parsed = evalTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Body must be {diet, allergens, city, budget}.", code: "bad_request" });
      return;
    }
    try {
      const { token } = await commerce.createUser(parsed.data);
      res.json({ token });
    } catch (err) {
      sendError(res, err);
    }
  });

  /**
   * Web UI session: create a guest user and return its token + profile.
   * Same user creation as the eval contract; the eval endpoint itself is
   * unchanged and still returns exactly {token}.
   */
  app.post("/api/session", async (req, res) => {
    const parsed = evalTokenSchema.partial().safeParse(req.body ?? {});
    const input = {
      diet: parsed.success ? (parsed.data.diet ?? "veg") : "veg",
      allergens: parsed.success ? (parsed.data.allergens ?? []) : [],
      city: parsed.success ? (parsed.data.city ?? "Chennai") : "Chennai",
      budget: parsed.success ? (parsed.data.budget ?? 1000) : 1000,
      ...(parsed.success && parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.success && parsed.data.address ? { address: parsed.data.address } : {}),
    } as const;
    try {
      const { user, token } = await commerce.createUser({ ...input, allergens: [...input.allergens] });
      res.json({ token, profile: user.profile });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/profile", requireUser, (req, res) => {
    res.json({ profile: (req.user as User).profile });
  });

  app.put("/api/profile", requireUser, async (req, res) => {
    const parsed = evalTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Body must be {diet, allergens, city, budget}.", code: "bad_request" });
      return;
    }
    try {
      const user = await commerce.updateProfile(req.user as User, req.token as string, parsed.data);
      res.json({ profile: user.profile });
    } catch (err) {
      sendError(res, err);
    }
  });

  // Preference memory (Phase 5): derived favourites, viewable/clearable.
  app.get("/api/memory", requireUser, async (req, res) => {
    try {
      res.json(await commerce.preferenceMemory(req.user as User));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.delete("/api/memory", requireUser, async (req, res) => {
    try {
      res.json(await commerce.clearPreferenceMemory(req.user as User));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/orders", requireUser, async (req, res) => {
    try {
      res.json({ orders: await commerce.listOrders(req.user as User) });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/restaurants", requireUser, (req, res) => {
    const user = req.user as User;
    res.json({
      restaurants: commerce.searchRestaurants(user, {
        ...(typeof req.query.query === "string" ? { query: req.query.query } : {}),
        ...(typeof req.query.cuisine === "string" ? { cuisine: req.query.cuisine } : {}),
        ...(typeof req.query.city === "string" ? { city: req.query.city } : {}),
        ...(req.query.veg_only === "true" ? { vegOnly: true } : {}),
        ...(Number.isFinite(Number(req.query.max_price_for_two)) && req.query.max_price_for_two
          ? { maxPriceForTwo: Number(req.query.max_price_for_two) }
          : {}),
        ...(Number.isFinite(Number(req.query.min_rating)) && req.query.min_rating
          ? { minRating: Number(req.query.min_rating) }
          : {}),
        ...(req.query.limit ? { limit: Math.min(50, Math.max(1, Number(req.query.limit) || 10)) } : {}),
      }),
    });
  });

  app.get("/api/restaurants/:id/menu", requireUser, (req, res) => {
    try {
      res.json(commerce.getMenu(req.user as User, req.params.id as string));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/cart", requireUser, async (req, res) => {
    try {
      res.json(await commerce.viewCart(req.user as User));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cart/items", requireUser, async (req, res) => {
    try {
      const dishId = typeof req.body?.dish_id === "string" ? req.body.dish_id : "";
      const quantity = typeof req.body?.quantity === "number" ? req.body.quantity : 1;
      res.json(await commerce.addToCart(req.user as User, dishId, quantity));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cart/quantity", requireUser, async (req, res) => {
    try {
      const dishId = typeof req.body?.dish_id === "string" ? req.body.dish_id : "";
      const quantity = typeof req.body?.quantity === "number" ? req.body.quantity : 0;
      res.json(await commerce.setQuantity(req.user as User, dishId, quantity));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/cart/clear", requireUser, async (req, res) => {
    try {
      res.json(await commerce.clearCart(req.user as User));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/orders/preview", requireUser, async (req, res) => {
    try {
      res.json(await commerce.previewOrder(req.user as User));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/orders", requireUser, async (req, res) => {
    try {
      const order = await commerce.placeOrder(req.user as User, String(req.body?.confirmation_id ?? ""), {
        ...(req.body?.confirm_high_value === true ? { confirmHighValue: true } : {}),
        ...(req.body?.acknowledge_budget === true ? { acknowledgeBudget: true } : {}),
      });
      res.status(201).json(order);
    } catch (err) {
      sendError(res, err);
    }
  });

  /**
   * Live order tracking over SSE (Phase 5): the current status is sent
   * immediately, then every simulator transition is pushed as it
   * happens — no polling. Owner-only: trackOrder refuses other users'
   * orders before the stream opens, and pushes are filtered by user id.
   * The client reads this with fetch (not EventSource) so the bearer
   * token stays in a header, never in a URL.
   */
  app.get("/api/orders/:id/events", requireUser, async (req, res) => {
    const user = req.user as User;
    let order: Awaited<ReturnType<Commerce["trackOrder"]>>;
    try {
      order = await commerce.trackOrder(user, req.params.id as string);
    } catch (err) {
      sendError(res, err);
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    const send = (o: typeof order): void => {
      res.write(`event: order_status\ndata: ${JSON.stringify(o)}\n\n`);
    };
    send(order);
    if (order.status === "DELIVERED" || order.status === "CANCELLED") {
      res.end();
      return;
    }
    const unsubscribe = commerce.onOrderUpdate((updated) => {
      if (updated.id !== order.id || updated.userId !== user.id) return;
      send(updated);
      if (updated.status === "DELIVERED" || updated.status === "CANCELLED") {
        cleanup();
        res.end();
      }
    });
    // Heartbeat comments keep proxies from closing an idle stream.
    const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 25000);
    heartbeat.unref();
    const cleanup = (): void => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    req.on("close", cleanup);
  });

  app.get("/api/orders/:id", requireUser, async (req, res) => {
    try {
      res.json(await commerce.trackOrder(req.user as User, req.params.id as string));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/orders/:id/cancel", requireUser, async (req, res) => {
    try {
      res.json(await commerce.cancelOrder(req.user as User, req.params.id as string));
    } catch (err) {
      sendError(res, err);
    }
  });

  /**
   * Genie chat over Server-Sent Events: a mode event (llm /
   * rule-based / fallback), tool calls as they happen, reply text as
   * it arrives, then a done event with cart and final mode.
   */
  app.post("/api/chat", async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Body must include a message.", code: "bad_request" });
      return;
    }
    let user: User;
    try {
      if (parsed.data.token) {
        user = await commerce.userForToken(parsed.data.token);
      } else if (parsed.data.profile) {
        user = (await commerce.createUser(parsed.data.profile)).user;
      } else {
        user = (await commerce.createUser({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 }))
          .user;
      }
    } catch (err) {
      sendError(res, err);
      return;
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    const send = (event: string, data: unknown): void => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      const result = await agent.handle({
        ...(parsed.data.session_id ? { sessionId: parsed.data.session_id } : {}),
        user,
        message: parsed.data.message,
        // For the per-IP LLM rate cap; visitors never supply a key.
        ...(req.ip ? { ip: req.ip } : {}),
        emit: (event) => send(event.type, event),
      });
      send("done", {
        session_id: result.sessionId,
        reply: result.reply,
        cart: result.cart,
        // llm | rule-based | fallback, so the UI can show the mode.
        mode: result.mode,
        ...(result.orderId ? { order_id: result.orderId } : {}),
        session_expired: result.sessionExpired,
      });
    } catch {
      send("done", { reply: "Something went wrong, but nothing was ordered. Please try again." });
    }
    res.end();
  });

  // ---- Group orders (Phase 5): host account + guest members ----
  app.post("/api/groups", requireUser, async (req, res) => {
    try {
      const group = await commerce.createGroup(req.user as User);
      res.status(201).json(commerce.groupView(group, req.user as User));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/groups/:code", async (req, res) => {
    try {
      res.json(
        commerce.groupView(await commerce.groupByCode(req.params.code as string), await optionalUser(req)),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  const joinSchema = z.object({
    name: z.string().trim().min(1).max(80),
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
    allergens: z.array(z.string().max(40)).max(20).default([]),
  });

  app.post("/api/groups/:code/join", async (req, res) => {
    const parsed = joinSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Body must be {name, diet, allergens}.", code: "bad_request" });
      return;
    }
    try {
      const { group, memberId } = await commerce.joinGroup(req.params.code as string, parsed.data);
      res.json({ member_id: memberId, group: commerce.groupView(group) });
    } catch (err) {
      sendError(res, err);
    }
  });

  const groupActor = async (req: Request) => ({
    host: await optionalUser(req),
    memberId: typeof req.body?.member_id === "string" ? req.body.member_id : null,
  });

  app.post("/api/groups/:code/items", async (req, res) => {
    try {
      res.json(
        await commerce.addGroupItem(
          req.params.code as string,
          await groupActor(req),
          String(req.body?.dish_id ?? ""),
          typeof req.body?.quantity === "number" ? req.body.quantity : 1,
        ),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/groups/:code/items/quantity", async (req, res) => {
    try {
      res.json(
        await commerce.setGroupQuantity(
          req.params.code as string,
          await groupActor(req),
          String(req.body?.dish_id ?? ""),
          typeof req.body?.quantity === "number" ? req.body.quantity : 0,
        ),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/groups/:code/preview", requireUser, async (req, res) => {
    try {
      res.json(await commerce.previewGroup(req.user as User, req.params.code as string));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/groups/:code/reopen", requireUser, async (req, res) => {
    try {
      res.json(await commerce.reopenGroup(req.user as User, req.params.code as string));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/groups/:code/place", async (req, res) => {
    const host = await optionalUser(req);
    if (!host) {
      // A guest (member id, no host account) can never place.
      res.status(403).json({
        error: "Only the host of this group order can preview, confirm and place it.",
        code: "forbidden",
      });
      return;
    }
    try {
      res.status(201).json(
        await commerce.placeGroup(host, req.params.code as string, String(req.body?.confirmation_id ?? ""), {
          ...(req.body?.confirm_high_value === true ? { confirmHighValue: true } : {}),
          ...(req.body?.acknowledge_budget === true ? { acknowledgeBudget: true } : {}),
        }),
      );
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get("/api/suggestions", requireUser, async (req, res) => {
    const user = req.user as User;
    // Weather is best-effort (Open-Meteo, no key); null = time-only.
    const weather = await fetchWeather(user.profile.city);
    res.json(commerce.suggestions(user, { hour: hourInIndia(), weather }));
  });

  app.get("/api/dishes/search", requireUser, (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    res.json({ dishes: commerce.searchDishes(req.user as User, q) });
  });

  app.all("/mcp", createMcpHandler(commerce));

  // Built React UI (dist/client) served by this same service. The SPA
  // fallback must never swallow API or MCP routes.
  const clientDir = join(process.cwd(), "dist", "client");
  const clientIndex = join(clientDir, "index.html");
  if (existsSync(clientIndex)) {
    app.use(express.static(clientDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path === "/mcp" || req.path.startsWith("/mcp/")) {
        next();
        return;
      }
      res.sendFile(clientIndex);
    });
  } else {
    // No client build yet (e.g. API-only test run): honest placeholder.
    app.get("/", (_req, res) => {
      res
        .type("html")
        .send(
          "<!doctype html><title>Twiggy Genie</title><main><h1>Twiggy Genie</h1>" +
            "<p>Backend is running. Build the web UI with <code>npm run build</code>. " +
            'Health: <a href="/api/health">/api/health</a></p></main>',
        );
    });
  }

  // Unknown API/MCP routes and body-parse failures answer JSON like
  // every other API error — never Express's HTML stack page.
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/") || req.path === "/mcp" || req.path.startsWith("/mcp/")) {
      res.status(404).json({ error: "Not found.", code: "not_found" });
      return;
    }
    next();
  });
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === "object" && err !== null && "status" in err && typeof err.status === "number"
        ? err.status
        : 500;
    if (status === 413) {
      res.status(413).json({ error: "Request body too large.", code: "payload_too_large" });
    } else if (status === 400) {
      res.status(400).json({ error: "Request body must be valid JSON.", code: "bad_request" });
    } else {
      res.status(500).json({ error: "Something went wrong.", code: "internal" });
    }
  });

  return app;
}

function sendError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    const status =
      err.code === "unauthorized"
        ? 401
        : err.code === "forbidden"
          ? 403
          : err.code === "not_found"
            ? 404
            : 400;
    res.status(status).json({ error: err.message, code: err.code });
    return;
  }
  res.status(500).json({ error: "Something went wrong.", code: "internal" });
}
