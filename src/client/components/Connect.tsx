import { Bot, Check, Copy, KeyRound, PlugZap, ShieldAlert, Wrench } from "lucide-react";
import { useState } from "react";
import type { Diet, Profile } from "../types";
import { ALLERGENS, CITIES, DIET_LABELS } from "../types";

/** Exactly the eight MCP tools the server exposes (src/server/tools.ts). */
const MCP_TOOLS: { name: string; does: string }[] = [
  { name: "search_restaurants", does: "Search restaurants by cuisine, veg, price, rating" },
  { name: "get_menu", does: "Read a menu; blocked dishes are marked with the reason" },
  { name: "add_to_cart", does: "Add a dish — diet and allergies checked before it lands" },
  { name: "view_cart", does: "Cart with subtotal, delivery fee, tax and total" },
  { name: "preview_order", does: "Preview the order and get a confirmation id" },
  { name: "place_order", does: "Place the previewed order with that confirmation id" },
  { name: "track_order", does: "Track an order's status and ETA" },
  { name: "cancel_order", does: "Cancel an order that is still placed/accepted" },
];

/**
 * "Connect your AI" (Phase 5): explains MCP in plain words, mints a
 * test token for a chosen profile via POST /api/eval/token, and gives
 * a copyable setup snippet. The token is shown once here; it is a
 * bearer credential for that test user, so treat it like a password.
 */
export function Connect({ profile }: { profile: Profile }) {
  const [diet, setDiet] = useState<Diet>(profile.diet);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [city, setCity] = useState(profile.city);
  const [budget, setBudget] = useState(profile.budget);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const mcpUrl = `${window.location.origin}/mcp`;
  const snippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: { Authorization: `Bearer ${token ?? "<your-test-token>"}` },
        },
      },
    },
    null,
    2,
  );

  const copy = (label: string, text: string) => {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => setCopied(label))
      .catch(() => setCopied(null));
  };

  const getToken = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ diet, allergens, city, budget }),
      });
      const body = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !body.token) throw new Error(body.error ?? "Could not get a token.");
      setToken(body.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not get a token.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <h1>Connect your AI</h1>
      <p className="hero-sub">
        Twiggy Genie speaks MCP (Model Context Protocol), so any AI assistant that supports MCP can order food
        here for you — searching, adding to your cart, previewing, and placing an order only after you approve
        the preview. The same checks apply either way. Your diet and allergies are checked before anything is
        added, whichever assistant is asking.
      </p>

      <section className="memory-box" aria-label="The eight MCP tools">
        <h2 className="icon-title">
          <Wrench size={20} strokeWidth={1.75} aria-hidden="true" /> The 8 tools your AI gets
        </h2>
        <ul className="cart-items tool-list">
          {MCP_TOOLS.map((tool) => (
            <li key={tool.name}>
              <span className="cart-item-name">
                <code>{tool.name}</code>
              </span>
              <span className="muted small">{tool.does}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">
          Ordering flow: your AI calls <code>preview_order</code>, shows you the preview, and only after your
          explicit approval calls <code>place_order</code> with the confirmation id. Orders above ₹2,000 or
          over budget need a second confirmation. Confirmation ids expire in 5 minutes and work once.
        </p>
      </section>

      <section className="memory-box" aria-label="Get a test token">
        <h2 className="icon-title">
          <KeyRound size={20} strokeWidth={1.75} aria-hidden="true" /> Get a test token
        </h2>
        <p className="muted small">
          Pick the profile the token should carry. It creates a fresh test user with those food rules — the
          token is its bearer credential, so keep it private.
        </p>
        <form
          className="profile-form"
          onSubmit={(e) => {
            e.preventDefault();
            void getToken();
          }}
        >
          <fieldset>
            <legend>Diet</legend>
            <div className="radio-row">
              {(Object.keys(DIET_LABELS) as Diet[]).map((d) => (
                <label key={d} className="check-label">
                  <input type="radio" name="connect-diet" checked={diet === d} onChange={() => setDiet(d)} />
                  {DIET_LABELS[d]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Allergens to block</legend>
            <div className="check-grid">
              {ALLERGENS.map((allergen) => (
                <label key={allergen} className="check-label">
                  <input
                    type="checkbox"
                    checked={allergens.includes(allergen)}
                    onChange={(e) =>
                      setAllergens((a) =>
                        e.target.checked ? [...a, allergen] : a.filter((x) => x !== allergen),
                      )
                    }
                  />
                  {allergen.replaceAll("_", " ")}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            City
            <select value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Budget (₹)
            <input
              type="number"
              min={1}
              step={50}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value) || 0)}
              inputMode="numeric"
            />
          </label>
          <button
            type="submit"
            className="primary-btn"
            disabled={busy || budget <= 0}
            title={budget <= 0 ? "Budget must be above ₹0" : undefined}
          >
            <KeyRound size={20} strokeWidth={1.75} aria-hidden="true" />{" "}
            {busy ? "Getting token…" : "Get test token"}
          </button>
          {budget <= 0 && <p className="btn-hint">Enter a budget above ₹0 to get a token.</p>}
          {error && (
            <p role="alert" className="block-note">
              <ShieldAlert size={16} strokeWidth={1.75} aria-hidden="true" /> {error}
            </p>
          )}
          {token && (
            <p role="status">
              Your test token: <code>{token}</code>{" "}
              <button type="button" className="text-btn" onClick={() => copy("token", token)}>
                {copied === "token" ? "Copied" : "Copy token"}
              </button>
            </p>
          )}
        </form>
      </section>

      <section className="memory-box" aria-label="MCP setup snippet">
        <h2 className="icon-title">
          <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> MCP setup
        </h2>
        <p className="muted small">
          Paste this into your AI client's MCP configuration. Endpoint: <code>{mcpUrl}</code> (Streamable
          HTTP, bearer token in the Authorization header).
        </p>
        <textarea
          className="snippet"
          readOnly
          rows={9}
          value={snippet}
          aria-label="MCP setup snippet"
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="secondary-btn" onClick={() => copy("snippet", snippet)}>
          {copied === "snippet" ? (
            <Check size={20} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Copy size={20} strokeWidth={1.75} aria-hidden="true" />
          )}{" "}
          {copied === "snippet" ? "Copied" : "Copy setup snippet"}
        </button>
        <p className="muted small">
          Or from a terminal:{" "}
          <code>
            curl -X POST {window.location.origin}/api/eval/token -H 'Content-Type: application/json' -d '{"{"}
            "diet":"veg","allergens":["peanut"],"city":"Chennai","budget":1000{"}"}'
          </code>
        </p>
      </section>
    </div>
  );
}
