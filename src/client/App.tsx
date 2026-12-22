import {
  Bot,
  Compass,
  MapPin,
  Menu as MenuIcon,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TriangleAlert,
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
import { BootScreen } from "./components/Boot";
import { CartPanel } from "./components/CartPanel";
import { Chat } from "./components/Chat";
import { Connect } from "./components/Connect";
import { Group } from "./components/Group";
import { Home } from "./components/Home";
import { Menu } from "./components/Menu";
import { Profile } from "./components/Profile";
import { Tracking } from "./components/Tracking";
import type { AgentMode, Cart, ChatMessage, Profile as ProfileData } from "./types";
import { EMPTY_CART, rupees } from "./types";

type Screen = "home" | "menu" | "chat" | "tracking" | "profile" | "group" | "connect" | "notfound";

const SCREEN_TITLES: Record<Screen, string> = {
  home: "Twiggy Genie — order food, or ask Genie to",
  menu: "Menu · Twiggy Genie",
  chat: "Ask Genie · Twiggy Genie",
  tracking: "Track your order · Twiggy Genie",
  profile: "Your profile, diet and allergies · Twiggy Genie",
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
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const byPath: Record<string, Screen> = {
    "/": "home",
    "/index.html": "home",
    "/chat": "chat",
    "/tracking": "tracking",
    "/track": "tracking",
    "/profile": "profile",
    "/group": "group",
    "/connect": "connect",
  };
  return byPath[path] ?? "notfound";
}

const TOKEN_KEY = "twg_token";
const SESSION_KEY = "twg_chat_session";
const ORDER_KEY = "twg_last_order";
const PROFILE_KEY = "twg_profile";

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
  // First-add delight (creative task 0): once per browser session, the
  // hero tiffin's first tier drops in and its seal shows "checked".
  const [sealChecked, setSealChecked] = useState(false);
  const prevItemCount = useRef<number | null>(null);
  const [cartOpenMobile, setCartOpenMobile] = useState(false);
  // M1: at phone widths the nav lives in a menu sheet under one
  // header bar (logo, city, Menu); desktop keeps the inline nav.
  const [navOpen, setNavOpen] = useState(false);
  const nextId = useRef(1);

  // S8: a stale bearer token must never leave a blank screen.
  // Recovery is silent when it works: drop the dead token/chat
  // session, start a fresh session with the visitor's saved profile
  // (diet/allergens/city/budget preserved), and let the caller retry.
  // Only a failed recovery shows a plain retry notice.
  const recoveringRef = useRef(false);
  const recoverSession = useCallback(async (): Promise<string | null> => {
    if (recoveringRef.current) return null;
    recoveringRef.current = true;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(ORDER_KEY);
    setOrderId(null);
    setClaspClosed(false);
    let saved: ProfileData | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null") as ProfileData | null;
    } catch {
      saved = null;
    }
    try {
      const created = await createSession(
        saved
          ? {
              diet: saved.diet,
              allergens: saved.allergens,
              city: saved.city,
              budget: saved.budget,
              name: saved.name,
              address: saved.address,
            }
          : { diet: "veg", allergens: [], city: "Chennai", budget: 1000 },
      );
      localStorage.setItem(TOKEN_KEY, created.token);
      setToken(created.token);
      setProfile(created.profile);
      setCart(await getCart(created.token));
      return created.token;
    } catch {
      setToken(null);
      setProfile(null);
      setNotice("We could not start a new session. Nothing was ordered. Please reload to try again.");
      return null;
    } finally {
      recoveringRef.current = false;
    }
  }, []);

  // Keep a local profile snapshot so silent recovery can preserve it.
  useEffect(() => {
    if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  }, [profile]);

  // Session boot: reuse the stored token, else create a guest session.
  // A stored token the server rejects (401) is an expired session and
  // recovers with a clear notice; a network failure keeps the token
  // and shows the boot error instead of silently replacing the user.
  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      const stored = localStorage.getItem(TOKEN_KEY);
      if (!stored) {
        const created = await createSession({ diet: "veg", allergens: [], city: "Chennai", budget: 1000 });
        if (cancelled) return;
        localStorage.setItem(TOKEN_KEY, created.token);
        setToken(created.token);
        setProfile(created.profile);
        setCart(await getCart(created.token));
        return;
      }
      try {
        const [{ profile: p }, c] = await Promise.all([getProfile(stored), getCart(stored)]);
        if (cancelled) return;
        setToken(stored);
        setProfile(p);
        setCart(c);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          if (!cancelled) await recoverSession();
          return;
        }
        throw err;
      }
    };
    boot().catch(() => setNotice("Could not reach the Twiggy Genie server. Is it running?"));
    return () => {
      cancelled = true;
    };
  }, [recoverSession]);

  const showError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        void recoverSession();
        return;
      }
      setNotice(err instanceof Error ? err.message : "Something went wrong. Nothing was ordered.");
    },
    [recoverSession],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll to top on screen change
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen]);

  useEffect(() => {
    document.title = SCREEN_TITLES[screen];
  }, [screen]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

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
      const userMsg: ChatMessage = { id: nextId.current++, role: "user", text: message, toolCalls: [] };
      const genieId = nextId.current++;
      setMessages((m) => [...m, userMsg, { id: genieId, role: "genie", text: "", toolCalls: [] }]);
      const patch = (fn: (m: ChatMessage) => ChatMessage) =>
        setMessages((all) => all.map((m) => (m.id === genieId ? fn(m) : m)));
      // Phase 6 delight: the cart tiffin closes and seals on preview,
      // opens again on any edit, and stays shut once ordered.
      let sawPreview = false;
      let sawEdit = false;
      const attempt = async (useToken: string) => {
        sawPreview = false;
        sawEdit = false;
        const done = await streamChat(useToken, localStorage.getItem(SESSION_KEY), message, {
          onMode: setMode,
          onToolCall: (call) => {
            if (call.name === "preview_order") sawPreview = true;
            if (["add_to_cart", "set_quantity", "cancel_order"].includes(call.name)) sawEdit = true;
            patch((m) => ({ ...m, toolCalls: [...m.toolCalls, { ...call, id: nextId.current++ }] }));
          },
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
        if (done.order_id || sawPreview) setClaspClosed(true);
        else if (sawEdit || /cancelled that preview/.test(done.reply ?? "")) setClaspClosed(false);
      };
      try {
        await attempt(token);
      } catch (err) {
        // Stale token: silently start a fresh session with the saved
        // profile and retry this message once. No expired bubble.
        if (err instanceof ApiError && err.status === 401) {
          const fresh = await recoverSession();
          if (fresh) {
            patch((m) => ({ ...m, text: "", toolCalls: [] }));
            try {
              await attempt(fresh);
              return;
            } catch {
              // fall through to plain retry state
            }
          }
          patch((m) => ({
            ...m,
            text: "I could not restart your session, so nothing was ordered. Please reload and try again.",
          }));
        } else {
          patch((m) => ({
            ...m,
            text: "I could not reach the server, so nothing was ordered. Please try again.",
          }));
          showError(err);
        }
      } finally {
        setSending(false);
      }
    },
    [token, sending, showError, recoverSession],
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

  // Watch the cart go empty -> first dish (any screen, chat included).
  // A cart that loads already full is not a first add, so it stays quiet.
  useEffect(() => {
    const count = cart.items.reduce((sum, i) => sum + i.quantity, 0);
    const prev = prevItemCount.current;
    prevItemCount.current = count;
    if (prev === 0 && count > 0 && !sessionStorage.getItem("twg_first_add_done")) {
      sessionStorage.setItem("twg_first_add_done", "1");
      setSealChecked(true);
    }
  }, [cart]);

  const previewViaChat = useCallback(() => {
    setScreen("chat");
    setCartOpenMobile(false);
    void sendChat("Preview my order");
  }, [sendChat]);

  if (!token || !profile) {
    return <BootScreen notice={notice} />;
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
      onClick={() => {
        setScreen(target);
        setNavOpen(false);
      }}
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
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
          onClick={() => {
            setScreen("home");
            setNavOpen(false);
          }}
          aria-label="Twiggy Genie home"
        >
          {/* Single source mark: public/brand/logo.svg (tiffin + leaf,
              single colour leaf) next to the ink wordmark. */}
          <img src="/brand/logo.svg" width="30" height="30" alt="" aria-hidden="true" />
          <span>Twiggy Genie</span>
        </button>
        <button
          type="button"
          className="diet-chip"
          onClick={() => {
            setScreen("profile");
            setNavOpen(false);
          }}
          aria-label={`${profile.city} — delivering to ${profile.address}. Edit your profile, diet and allergies.`}
        >
          {/* City only (creative task 2): diet and allergies live on
              the hero tiffin seals, so the header does not repeat
              them in the same words on the first screen. */}
          <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
          <span className="diet-chip-city">{profile.city}</span>
        </button>
        <button
          type="button"
          className="menu-sheet-btn"
          aria-expanded={navOpen}
          aria-controls="main-nav"
          onClick={() => setNavOpen((open) => !open)}
        >
          {navOpen ? (
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <MenuIcon size={20} strokeWidth={1.75} aria-hidden="true" />
          )}
          Menu
        </button>
        <nav id="main-nav" className={navOpen ? "app-nav open" : "app-nav"} aria-label="Main">
          {navButton("home", "Restaurants", UtensilsCrossed)}
          {navButton("tracking", "Track", MapPin)}
          {navButton("group", "Group", Users)}
          {navButton("connect", "Connect AI", Bot)}
          {navButton("profile", "Profile", UserRound)}
          <button
            type="button"
            className={screen === "chat" ? "ask-genie active" : "ask-genie"}
            aria-current={screen === "chat" ? "page" : undefined}
            onClick={() => {
              setScreen("chat");
              setNavOpen(false);
            }}
          >
            <Sparkles size={20} strokeWidth={1.75} aria-hidden="true" /> Ask Genie
          </button>
        </nav>
      </header>

      {notice && (
        <div className="notice" role="alert">
          <p>
            <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" /> {notice}
          </p>
          <button type="button" className="text-btn" onClick={() => setNotice(null)}>
            <X size={20} strokeWidth={1.75} aria-hidden="true" /> Dismiss
          </button>
        </div>
      )}

      <div className={screen === "chat" ? "layout layout-chat" : "layout"} id="main">
        <main className="layout-main">
          {screen === "home" && (
            <Home
              token={token}
              profile={profile}
              sealChecked={sealChecked}
              cartCount={itemCount}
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
                <Compass size={40} strokeWidth={1.75} aria-hidden="true" />
                <h1>This page wandered off the route.</h1>
                <p>
                  That link does not match any Twiggy Genie screen. Your cart and food rules are untouched —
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
                  <UtensilsCrossed size={20} strokeWidth={1.75} aria-hidden="true" /> Back to restaurants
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
                    setNotice("Profile saved. We will check these settings on every dish from now on.");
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
            <ShoppingBag size={24} strokeWidth={1.75} aria-hidden="true" />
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
          <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />
          Twiggy Genie — order here, ask Genie in chat, or let your AI assistant order for you. Your diet and
          allergies are checked before anything is added, every time.
        </p>
      </footer>
    </div>
  );
}
