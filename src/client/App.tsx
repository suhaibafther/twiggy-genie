import {
  Bot,
  Compass,
  Leaf,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserRound,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  addToCart,
  clearCart,
  createSession,
  getCart,
  getProfile,
  saveProfile,
  setQuantity,
  streamChat,
  subscribeOrderEvents,
} from "./api";
import { CartPanel } from "./components/CartPanel";
import { Chat } from "./components/Chat";
import { Connect } from "./components/Connect";
import { Group } from "./components/Group";
import { Home } from "./components/Home";
import { Menu } from "./components/Menu";
import { Profile } from "./components/Profile";
import { Tracking } from "./components/Tracking";
import type { AgentMode, Cart, ChatMessage, Profile as ProfileData } from "./types";
import { DIET_LABELS, EMPTY_CART, rupees } from "./types";

type Screen = "home" | "menu" | "chat" | "tracking" | "profile" | "group" | "connect" | "notfound";

const SCREEN_TITLES: Record<Screen, string> = {
  home: "Twiggy Genie — order food, or ask Genie to",
  menu: "Menu · Twiggy Genie",
  chat: "Ask Genie · Twiggy Genie",
  tracking: "Track your order · Twiggy Genie",
  profile: "Your profile & guardrails · Twiggy Genie",
  group: "Group order · Twiggy Genie",
  connect: "Connect your AI · Twiggy Genie",
  notfound: "Page not found · Twiggy Genie",
};

/** Initial screen from the URL. The app is state-routed, so an unknown
 *  path or ?screen= value lands on a real 404 view instead of silently
 *  pretending it was home. Shared group links (?group=CODE) win. */
function initialScreen(): Screen {
  const params = new URLSearchParams(window.location.search);
  if (params.get("group")) return "group";
  const requested = params.get("screen");
  if (requested) {
    const known: Screen[] = ["home", "chat", "tracking", "profile", "group", "connect"];
    return known.includes(requested as Screen) ? (requested as Screen) : "notfound";
  }
  const path = window.location.pathname;
  return path === "/" || path === "/index.html" ? "home" : "notfound";
}

const TOKEN_KEY = "twg_token";
const SESSION_KEY = "twg_chat_session";
const ORDER_KEY = "twg_last_order";

/**
 * App shell: owns the session (token + profile), cart, chat transcript
 * and current screen. All ordering rules stay on the server; this file
 * only coordinates screens and shows server messages honestly.
 * Phase 5 seams: SSE tracking push, preference memory, Hinglish/voice
 * and group orders would hook into sendChat / Tracking polling here.
 */
export function App() {
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  // Shared group link (?group=CODE) opens straight on the group screen;
  // unknown paths open the 404 view.
  const groupCodeParam = new URLSearchParams(window.location.search).get("group");
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(() => localStorage.getItem(ORDER_KEY));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mode, setMode] = useState<AgentMode | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [claspClosed, setClaspClosed] = useState(false);
  const [cartOpenMobile, setCartOpenMobile] = useState(false);
  const nextId = useRef(1);

  // Session boot: reuse the stored token, else create a guest session.
  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      const stored = localStorage.getItem(TOKEN_KEY);
      try {
        if (stored) {
          const [{ profile: p }, c] = await Promise.all([getProfile(stored), getCart(stored)]);
          if (cancelled) return;
          setToken(stored);
          setProfile(p);
          setCart(c);
          return;
        }
        throw new ApiError(401, "No session yet.");
      } catch {
        const created = await createSession({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 });
        if (cancelled) return;
        localStorage.setItem(TOKEN_KEY, created.token);
        setToken(created.token);
        setProfile(created.profile);
        setCart(await getCart(created.token));
      }
    };
    boot().catch(() => setNotice("Could not reach the Twiggy Genie server. Is it running?"));
    return () => {
      cancelled = true;
    };
  }, []);

  const showError = useCallback((err: unknown) => {
    setNotice(err instanceof Error ? err.message : "Something went wrong. Nothing was ordered.");
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to top on screen change
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen]);

  useEffect(() => {
    document.title = SCREEN_TITLES[screen];
  }, [screen]);

  const cartAction = useCallback(
    async (action: (t: string) => Promise<Cart>) => {
      if (!token) return;
      setBusy(true);
      setClaspClosed(false);
      try {
        setCart(await action(token));
        setNotice(null);
      } catch (err) {
        showError(err);
        // Re-sync so the UI never shows a cart the server rejected.
        getCart(token)
          .then(setCart)
          .catch(() => undefined);
      } finally {
        setBusy(false);
      }
    },
    [token, showError],
  );

  const sendChat = useCallback(
    async (message: string) => {
      if (!token || sending) return;
      setSending(true);
      setClaspClosed(false);
      const userMsg: ChatMessage = { id: nextId.current++, role: "user", text: message, toolCalls: [] };
      const genieId = nextId.current++;
      setMessages((m) => [...m, userMsg, { id: genieId, role: "genie", text: "", toolCalls: [] }]);
      const patch = (fn: (m: ChatMessage) => ChatMessage) =>
        setMessages((all) => all.map((m) => (m.id === genieId ? fn(m) : m)));
      try {
        const done = await streamChat(token, localStorage.getItem(SESSION_KEY), message, {
          onMode: setMode,
          onToolCall: (call) =>
            patch((m) => ({ ...m, toolCalls: [...m.toolCalls, { ...call, id: nextId.current++ }] })),
          onText: (text) => patch((m) => ({ ...m, text: m.text + text })),
        });
        if (done.session_id) localStorage.setItem(SESSION_KEY, done.session_id);
        if (done.mode) setMode(done.mode);
        if (done.cart) setCart(done.cart);
        if (done.reply) patch((m) => ({ ...m, text: done.reply as string }));
        if (done.order_id) {
          setOrderId(done.order_id);
          localStorage.setItem(ORDER_KEY, done.order_id);
          setClaspClosed(true);
          patch((m) => ({ ...m, orderId: done.order_id }));
        }
        if (done.session_expired) {
          setNotice(
            "Your previous chat session expired, so Genie started a new one. Your cart is unchanged.",
          );
        }
      } catch (err) {
        patch((m) => ({
          ...m,
          text: "I could not reach the server, so nothing was ordered. Please try again.",
        }));
        showError(err);
      } finally {
        setSending(false);
      }
    },
    [token, sending, showError],
  );

  // Live tracking pushed into chat (Phase 5): subscribe to the current
  // order's SSE stream and append a status card per transition. The
  // first event is the current status, which the user already knows,
  // so only later changes become messages; each status shows once.
  const seenStatuses = useRef(new Set<string>());
  useEffect(() => {
    if (!token || !orderId) return;
    let first = true;
    const unsubscribe = subscribeOrderEvents(
      token,
      orderId,
      (order) => {
        const key = `${order.id}:${order.status}`;
        if (first) {
          first = false;
          seenStatuses.current.add(key);
          return;
        }
        if (seenStatuses.current.has(key)) return;
        seenStatuses.current.add(key);
        const label = order.status.replaceAll("_", " ").toLowerCase();
        setMessages((m) => [
          ...m,
          {
            id: nextId.current++,
            role: "genie",
            text: `Order ${order.id} from ${order.restaurantName} is now ${label}.`,
            toolCalls: [],
            orderId: order.id,
            trackingStatus: order.status,
          },
        ]);
      },
      () => undefined, // Tracking screen has the polling fallback.
    );
    return unsubscribe;
  }, [token, orderId]);

  const previewViaChat = useCallback(() => {
    setScreen("chat");
    setCartOpenMobile(false);
    void sendChat("Preview my order");
  }, [sendChat]);

  if (!token || !profile) {
    return (
      <main className="boot">
        <h1>Twiggy Genie</h1>
        <p role="status">{notice ?? "Setting up your session…"}</p>
      </main>
    );
  }

  const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);
  const cartPanel = (
    <CartPanel
      cart={cart}
      budget={profile.budget}
      claspClosed={claspClosed}
      busy={busy}
      onQuantity={(dishId, q) => void cartAction((t) => setQuantity(t, dishId, q))}
      onClear={() => void cartAction(clearCart)}
      onPreview={previewViaChat}
    />
  );

  const navButton = (target: Screen, label: string, Icon: typeof UtensilsCrossed) => (
    <button
      type="button"
      className={screen === target ? "nav-btn active" : "nav-btn"}
      aria-current={screen === target ? "page" : undefined}
      onClick={() => setScreen(target)}
    >
      <Icon size={17} strokeWidth={2.2} aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        <button
          type="button"
          className="wordmark"
          onClick={() => setScreen("home")}
          aria-label="Twiggy Genie home"
        >
          <svg width="30" height="30" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
            <path
              d="M14 18 Q24 4 34 18"
              fill="none"
              stroke="#0E1F1A"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <rect
              x="10"
              y="18"
              width="28"
              height="8"
              rx="4"
              fill="#FFFFFF"
              stroke="#0E1F1A"
              strokeOpacity="0.4"
              strokeWidth="2"
            />
            <rect x="10" y="27" width="28" height="8" rx="4" fill="#F0B429" />
            <rect x="10" y="36" width="28" height="8" rx="4" fill="#0B5D43" />
            <rect x="21" y="16" width="6" height="12" rx="3" fill="#9E174E" />
          </svg>
          <span>Twiggy Genie</span>
        </button>
        <button
          type="button"
          className="diet-chip"
          onClick={() => setScreen("profile")}
          aria-label={`${profile.city} · ${DIET_LABELS[profile.diet]}${profile.allergens.length > 0 ? ` · no ${profile.allergens.join(", ").replaceAll("_", " ")}` : ""} — delivering to ${profile.address}. Edit profile.`}
        >
          <MapPin size={15} strokeWidth={2.2} aria-hidden="true" />
          <span className="diet-chip-city">{profile.city}</span>
          <span aria-hidden="true">·</span>
          <Leaf size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>{DIET_LABELS[profile.diet]}</span>
          {profile.allergens.length > 0 && (
            <span>· no {profile.allergens.join(", ").replaceAll("_", " ")}</span>
          )}
        </button>
        <nav className="app-nav" aria-label="Main">
          {navButton("home", "Restaurants", UtensilsCrossed)}
          {navButton("tracking", "Track", MapPin)}
          {navButton("group", "Group", Users)}
          {navButton("connect", "Connect AI", Bot)}
          {navButton("profile", "Profile", UserRound)}
          <button
            type="button"
            className={screen === "chat" ? "ask-genie active" : "ask-genie"}
            aria-current={screen === "chat" ? "page" : undefined}
            onClick={() => setScreen("chat")}
          >
            <Sparkles size={17} strokeWidth={2.2} aria-hidden="true" /> Ask Genie
          </button>
        </nav>
      </header>

      {notice && (
        <div className="notice" role="alert">
          <p>{notice}</p>
          <button type="button" className="text-btn" onClick={() => setNotice(null)}>
            <X size={16} aria-hidden="true" /> Dismiss
          </button>
        </div>
      )}

      <div className={screen === "chat" ? "layout layout-chat" : "layout"} id="main">
        <main className="layout-main">
          {screen === "home" && (
            <Home
              token={token}
              profile={profile}
              onAddDish={(dishId) => void cartAction((t) => addToCart(t, dishId))}
              onOpenMenu={(id) => {
                setRestaurantId(id);
                setScreen("menu");
              }}
              onAskGenie={() => setScreen("chat")}
            />
          )}
          {screen === "menu" && restaurantId && (
            <Menu
              token={token}
              profile={profile}
              restaurantId={restaurantId}
              cart={cart}
              busy={busy}
              onBack={() => setScreen("home")}
              onAdd={(dishId) => void cartAction((t) => addToCart(t, dishId))}
              onQuantity={(dishId, q) => void cartAction((t) => setQuantity(t, dishId, q))}
            />
          )}
          {screen === "chat" && (
            <Chat
              messages={messages}
              mode={mode}
              sending={sending}
              onSend={(m) => void sendChat(m)}
              onTrack={(id) => {
                setOrderId(id);
                setScreen("tracking");
              }}
            />
          )}
          {screen === "tracking" && (
            <Tracking
              token={token}
              profile={profile}
              orderId={orderId}
              onSelectOrder={setOrderId}
              onAskGenie={() => setScreen("chat")}
            />
          )}
          {screen === "group" && (
            <Group
              token={token}
              initialCode={groupCodeParam}
              onPlaced={(id) => {
                setOrderId(id);
                localStorage.setItem(ORDER_KEY, id);
                setClaspClosed(true);
                setNotice("Group order placed. Live tracking updates will appear in chat.");
              }}
            />
          )}
          {screen === "notfound" && (
            <div className="screen">
              <div className="state-box empty-state notfound">
                <Compass size={40} strokeWidth={1.7} aria-hidden="true" />
                <h1>This page wandered off the route.</h1>
                <p>
                  That link does not match any Twiggy Genie screen. Your cart and guardrails are untouched —
                  head home and order from there.
                </p>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => {
                    window.history.replaceState(null, "", "/");
                    setScreen("home");
                  }}
                >
                  <UtensilsCrossed size={17} aria-hidden="true" /> Back to restaurants
                </button>
              </div>
            </div>
          )}
          {screen === "connect" && <Connect profile={profile} />}
          {screen === "profile" && (
            <Profile
              key={JSON.stringify(profile)}
              token={token}
              profile={profile}
              saving={savingProfile}
              onSave={(draft) => {
                setSavingProfile(true);
                saveProfile(token, draft)
                  .then(({ profile: saved }) => {
                    setProfile(saved);
                    setNotice("Profile saved. Your guardrails now use these settings everywhere.");
                    setScreen("home");
                  })
                  .catch(showError)
                  .finally(() => setSavingProfile(false));
              }}
            />
          )}
        </main>

        <aside className="layout-cart" aria-label="Cart">
          {cartPanel}
        </aside>
      </div>

      {/* Phone cart bar: pinned below content on every screen, and below
          the chat sheet on the chat screen. Expands to the same panel. */}
      <div className="mobile-cart">
        {cartOpenMobile && <div className="mobile-cart-sheet">{cartPanel}</div>}
        <button
          type="button"
          className="mobile-cart-bar"
          aria-expanded={cartOpenMobile}
          onClick={() => setCartOpenMobile((open) => !open)}
        >
          <span className="mobile-cart-label">
            <ShoppingBag size={18} strokeWidth={2.2} aria-hidden="true" />
            {itemCount === 0 ? (
              "Cart is empty"
            ) : (
              <>
                <span key={itemCount} className="cart-badge cart-badge-on-dark">
                  {itemCount}
                </span>
                <span>
                  item{itemCount === 1 ? "" : "s"} · {rupees(cart.total)}
                </span>
              </>
            )}
          </span>
          <span>{cartOpenMobile ? "Hide cart" : "View cart"}</span>
        </button>
      </div>

      <footer className="app-footer">
        <p className="footer-line">
          <ShieldCheck size={16} strokeWidth={2.2} aria-hidden="true" />
          Twiggy Genie — order from this UI, from Genie chat, or from any AI assistant over MCP. Guardrails
          are enforced in code, not in a prompt.
        </p>
      </footer>
    </div>
  );
}
