/**
 * Design-gate screenshots + accessibility audit (Phase 4).
 *
 * Boots the BUILT server (run `npm run build` first) on a spare port,
 * seeds a session + cart through the real API (veg, peanut allergy),
 * then drives the real UI: home -> menu -> chat checkout preview ->
 * explicit yes -> tracking -> group order -> connect-your-AI.
 * Screenshots each screen at 360px and 1440px into
 * docs/screenshots/, and runs axe-core on each
 * screen. Exits non-zero if axe reports serious/critical violations.
 *
 * Usage: npm run build && npm run screenshots
 * Set BASE_URL to shoot an already-running server instead.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Page } from "playwright";

const PORT = 3217;
const BASE = process.env.BASE_URL ?? `http://127.0.0.1:${PORT}`;
const OUT = "docs/screenshots";

async function waitForHealth(): Promise<void> {
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // server not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server did not start at ${BASE}. Did you run npm run build?`);
}

async function api<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return (await res.json()) as T;
}

/** Seed: veg + peanut-allergic user with a 3-dish cart from the first
 * open Chennai restaurant in whatever catalog is loaded (official
 * dataset names/ids in production, seed names in tests). */
async function seedToken(): Promise<string> {
  const { token } = await api<{ token: string }>("/api/session", null, {
    diet: "veg",
    allergens: ["peanut"],
    city: "Chennai",
    budget: 5000,
    address: "Home, Chennai",
  });
  const { restaurants } = await api<{
    restaurants: { restaurant_id: string; name: string; is_open: boolean }[];
  }>("/api/restaurants?limit=25", token);
  const first = restaurants.find((r) => r.is_open) ?? restaurants[0];
  if (!first) throw new Error("No restaurants to seed screenshots from");
  const menu = await api<{ dishes: { dish_id: string; name: string; blocked: boolean }[] }>(
    `/api/restaurants/${first.restaurant_id}/menu`,
    token,
  );
  const safe = menu.dishes.filter((d) => !d.blocked).slice(0, 3);
  for (const [index, dish] of safe.entries()) {
    await api("/api/cart/items", token, { dish_id: dish.dish_id, quantity: index === 0 ? 2 : 1 });
  }
  return token;
}

interface AuditResult {
  screen: string;
  width: number;
  violations: { id: string; impact: string | null | undefined; nodes: number }[];
}

async function shoot(page: Page, name: string, width: number, audits: AuditResult[]): Promise<void> {
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${OUT}/${name}-${width}.png` });
  const results = await new AxeBuilder({ page }).analyze();
  audits.push({
    screen: name,
    width,
    violations: results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
  });
  console.log(
    `shot ${name}-${width}.png, axe violations: ${results.violations.length}${results.violations.length ? ` (${results.violations.map((v) => `${v.id}:${v.impact}`).join(", ")})` : ""}`,
  );
}

/** At phone widths the nav is behind the Menu sheet button (M1). */
async function gotoNav(page: Page, name: string): Promise<void> {
  const menuBtn = page.getByRole("button", { name: "Menu", exact: true });
  if (await menuBtn.isVisible().catch(() => false)) await menuBtn.click();
  await page.getByRole("button", { name, exact: name !== "Ask Genie" }).click();
}

async function runViewport(width: number, height: number, audits: AuditResult[]): Promise<void> {
  const token = await seedToken();
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript((t) => localStorage.setItem("twg_token", t), token);
  const page = await context.newPage();
  try {
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.getByRole("heading", { name: /Restaurants near you/ }).waitFor();
    await shoot(page, "home", width, audits);

    await page
      .getByRole("button", { name: /^See menu of / })
      .first()
      .click();
    await page.waitForTimeout(600);
    await shoot(page, "menu", width, audits);

    await gotoNav(page, "Ask Genie");
    await page.getByLabel("Message Genie").fill("checkout");
    await page.getByRole("button", { name: "Send" }).click();
    await page.getByRole("button", { name: "Yes, place the order" }).waitFor({ timeout: 10000 });
    await shoot(page, "chat", width, audits);

    // Explicit yes, exactly as a user would.
    await page.getByRole("button", { name: "Yes, place the order" }).click();
    await page.getByRole("button", { name: "Track this order" }).waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: "Track this order" }).click();
    await page.getByRole("heading", { name: "Track your order" }).waitFor();
    await page.waitForTimeout(1200);
    await shoot(page, "tracking", width, audits);

    // Phase 5 screens: group order (create as host) and Connect your AI.
    await gotoNav(page, "Group");
    await page.getByRole("heading", { name: "Group order" }).waitFor();
    await page.getByRole("button", { name: "Create group order" }).click();
    await page.getByRole("heading", { name: /Group [A-Z0-9]+/ }).waitFor();
    await shoot(page, "group", width, audits);

    await gotoNav(page, "Connect AI");
    await page.getByRole("heading", { name: "Connect your AI" }).waitFor();
    await shoot(page, "connect", width, audits);
  } finally {
    await browser.close();
  }
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  let server: ChildProcess | null = null;
  if (!process.env.BASE_URL) {
    server = spawn("node", ["dist/server/index.js"], {
      env: { ...process.env, PORT: String(PORT), ORDER_STEP_MS: "60000" },
      stdio: "inherit",
    });
  }
  try {
    await waitForHealth();
    const audits: AuditResult[] = [];
    await runViewport(360, 800, audits);
    await runViewport(1440, 900, audits);
    console.log("\nAxe audit summary:");
    let bad = 0;
    for (const a of audits) {
      const serious = a.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      bad += serious.length;
      console.log(
        `  ${a.screen} @${a.width}px: ${a.violations.length} violation(s)` +
          (a.violations.length
            ? ` — ${a.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes} node(s))`).join("; ")}`
            : ""),
      );
    }
    if (bad > 0) {
      console.error(`\n${bad} serious/critical axe violation(s). Fix before the design gate.`);
      process.exitCode = 1;
    }
  } finally {
    server?.kill();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
