import {
  Bike,
  Check,
  CircleX,
  Eye,
  ListOrdered,
  Mic,
  ReceiptText,
  Search,
  SendHorizontal,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  Volume2,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { AgentMode, ChatMessage, ToolCallLine } from "../types";
import {
  type SpeechRecognitionLike,
  speechRecognitionCtor,
  supportsSpokenReplies,
  supportsVoiceInput,
  transcriptFromEvent,
  type WindowLike,
} from "../voice";
import { ConfettiLite } from "./bits";
import { GenieArt } from "./Genie";

/** Plain mode names (creative task 6): what the visitor gets, not how
 *  the reply was produced. */
const MODE_LABELS: Record<AgentMode, string> = {
  llm: "AI mode",
  "rule-based": "Basic mode (no AI)",
  fallback: "Basic mode (AI unavailable)",
};

/**
 * Plain phrase for each step Genie took (creative task 6): the summary
 * line shows only this. The raw internal name and args live inside the
 * expandable details underneath, for anyone who wants them. Covers all
 * eight ordering steps plus the chat-only quantity change; an unknown
 * step still gets a plain phrase, never its internal name.
 */
function toolLabel(call: ToolCallLine): string {
  const arg = (key: string) => (typeof call.args[key] === "string" ? (call.args[key] as string) : "");
  switch (call.name) {
    case "search_restaurants":
      return arg("cuisine") ? `Looked for ${arg("cuisine")} restaurants` : "Looked for restaurants";
    case "get_menu":
      return "Read the menu";
    case "add_to_cart":
      return "Added the dish to your cart";
    case "set_quantity":
      return "Changed the quantity in your cart";
    case "view_cart":
      return "Checked your cart";
    case "preview_order":
      return "Checked your cart total";
    case "place_order":
      return "Placed your order after your yes";
    case "track_order":
      return "Checked where your order is";
    case "cancel_order":
      return "Cancelled your order";
    default:
      return "Took a step for you";
  }
}

const TOOL_ICONS: Record<string, typeof Search> = {
  search_restaurants: Search,
  get_menu: UtensilsCrossed,
  add_to_cart: ShoppingBag,
  set_quantity: ListOrdered,
  view_cart: Eye,
  preview_order: ReceiptText,
  place_order: Check,
  track_order: Bike,
  cancel_order: CircleX,
};

function ToolCallRow({ call }: { call: ToolCallLine }) {
  const Icon = TOOL_ICONS[call.name] ?? Sparkles;
  return (
    <details className="tool-call">
      <summary>
        <span className="tool-icon">
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
        {toolLabel(call)}
      </summary>
      <pre>{JSON.stringify({ tool: call.name, args: call.args }, null, 2)}</pre>
    </details>
  );
}

/** Safe mini-markdown: **bold**, *italic*, `code`, bullet/numbered lists.
 *  Builds React nodes only — model text can never inject HTML. */
function inlineMd(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2)
      return <em key={key}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={key}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function MarkdownText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = (key: string) => {
    if (!list) return;
    // biome-ignore lint/suspicious/noArrayIndexKey: static markdown render, order never changes
    const items = list.items.map((item, i) => <li key={`${key}-${i}`}>{inlineMd(item, `${key}-${i}`)}</li>);
    blocks.push(
      list.ordered ? (
        <ol key={key} className="md-list">
          {items}
        </ol>
      ) : (
        <ul key={key} className="md-list">
          {items}
        </ul>
      ),
    );
    list = null;
  };
  lines.forEach((line, i) => {
    const bullet = line.match(/^\s*[-•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (!list || list.ordered !== ordered) {
        flush(`l${i}`);
        list = { ordered, items: [] };
      }
      list.items.push((bullet ?? numbered)?.[1] as string);
    } else {
      flush(`l${i}`);
      if (line.trim())
        blocks.push(
          // biome-ignore lint/suspicious/noArrayIndexKey: static markdown render, order never changes
          <p key={`p${i}`} className="msg-para">
            {inlineMd(line, `p${i}`)}
          </p>,
        );
    }
  });
  flush("lend");
  return <div className="msg-text md">{blocks}</div>;
}

// First-paint skeleton shows once per page load, not on every return
// to the chat screen.
let chatSkeletonShown = false;

const STARTERS = [
  "Add a masala dosa under ₹200",
  "2 masala dosa add karo",
  "Enakku rendu dosa venum",
  "Show veg restaurants near me",
  "My usual, please",
  "Checkout",
];

/** Numbered clarifying options in Genie's last reply, as tap targets. */
function clarifyOptions(messages: ChatMessage[]): { n: number; label: string }[] {
  const last = [...messages].reverse().find((m) => m.role === "genie");
  if (!last || !/which|mean/i.test(last.text)) return [];
  const options: { n: number; label: string }[] = [];
  for (const match of last.text.matchAll(/(?:^|\n)\s*(\d+)[.)]\s*([^\n(]+)/g)) {
    options.push({ n: Number(match[1]), label: (match[2] as string).trim() });
  }
  return options.slice(0, 6);
}

export function Chat({
  messages,
  mode,
  sending,
  onSend,
  onTrack,
}: {
  messages: ChatMessage[];
  mode: AgentMode | null;
  sending: boolean;
  onSend: (message: string) => void;
  onTrack: (orderId: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [booting, setBooting] = useState(() => !chatSkeletonShown && messages.length === 0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Brief skeleton while the conversation surface settles on first
  // paint, then the welcome + starter chips resolve in.
  useEffect(() => {
    if (!booting) return;
    chatSkeletonShown = true;
    const timer = setTimeout(() => setBooting(false), 620);
    return () => clearTimeout(timer);
  }, [booting]);

  // Composer grows with Shift+Enter newlines, up to a few rows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resize on every draft change
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);
  // Voice (Phase 5): mic only when the browser really supports it.
  const win = window as unknown as WindowLike;
  const voiceInput = supportsVoiceInput(win);
  const spokenReplies = supportsSpokenReplies(win);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const spokenIdRef = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on every new message
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const lastGenie = [...messages].reverse().find((m) => m.role === "genie");
  const awaitingYes = Boolean(
    lastGenie && /(reply|say)[^.]*clear "yes"|yes" once more/i.test(lastGenie.text),
  );
  const options = clarifyOptions(messages);

  // Optional spoken replies: read each finished Genie message aloud.
  useEffect(() => {
    if (!speakReplies || sending) return;
    const last = [...messages].reverse().find((m) => m.role === "genie" && m.text.trim());
    if (!last || last.id === spokenIdRef.current) return;
    spokenIdRef.current = last.id;
    const Ctor = win.SpeechSynthesisUtterance;
    if (win.speechSynthesis && Ctor) {
      const utterance = new Ctor(last.text);
      utterance.lang = "en-IN";
      win.speechSynthesis.cancel();
      win.speechSynthesis.speak(utterance);
    }
  }, [messages, sending, speakReplies]);

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = speechRecognitionCtor(win);
    if (!Ctor) return; // Button is hidden in that case; belt and braces.
    const recognition = new Ctor();
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const { finalText, interimText } = transcriptFromEvent(event);
      if (interimText) setDraft(interimText);
      // A spoken message goes through the exact same submit path as
      // typed text, so a spoken yes faces the same clear-yes rules.
      if (finalText) submit(finalText);
    };
    recognition.onerror = () => {
      setListening(false);
      setVoiceError("Voice input did not work (permission or browser). Typing still works.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setVoiceError(null);
    setListening(true);
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError("Voice input could not start. Typing still works.");
    }
  };

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setDraft("");
    onSend(trimmed);
  };

  return (
    <section className="chat-sheet" aria-label="Chat with Genie">
      <header className="chat-head">
        <div>
          <h1 className="icon-title">
            <span className="genie-avatar">
              <GenieArt variant="avatar" />
            </span>{" "}
            Genie
          </h1>
          <p className="muted small">Ask for a dish, edit your cart, or say checkout.</p>
        </div>
        <span className="mode-badge" role="status">
          {mode ? MODE_LABELS[mode] : "Ready"}
        </span>
        {spokenReplies && (
          <label className="check-label small speak-replies">
            <input
              type="checkbox"
              checked={speakReplies}
              onChange={(e) => setSpeakReplies(e.target.checked)}
            />
            <Volume2 size={16} strokeWidth={1.75} aria-hidden="true" /> Speak replies
          </label>
        )}
      </header>

      <div className="chat-scroll" ref={scrollRef} role="log" aria-live="polite" aria-label="Conversation">
        {booting && messages.length === 0 ? (
          <div className="chat-skeleton" role="status" aria-busy="true" aria-label="Loading conversation">
            <span className="sr-only">Loading conversation…</span>
            <div className="chat-skeleton-bubble wide" aria-hidden="true" />
            <div className="chat-skeleton-bubble" aria-hidden="true" />
            <div className="chat-skeleton-chips" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          </div>
        ) : (
          messages.length === 0 && (
            <div className="chat-welcome">
              <p>
                Tell me a craving in English, Hinglish or Tanglish. I check every dish against your diet and
                allergies, show the full total, and wait for your clear <strong>yes</strong> before ordering.
              </p>
              <fieldset className="starter-row">
                <legend className="sr-only">Starter prompts</legend>
                {STARTERS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="starter-chip"
                    disabled={sending}
                    title={sending ? "Genie is replying — wait for this turn to finish" : undefined}
                    onClick={() => submit(s)}
                  >
                    <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" /> {s}
                  </button>
                ))}
              </fieldset>
            </div>
          )
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={
              m.trackingStatus
                ? "msg msg-genie msg-tracking"
                : m.role === "user"
                  ? "msg msg-user"
                  : "msg msg-genie"
            }
          >
            <p className="msg-who">
              {m.trackingStatus ? "Live tracking update" : m.role === "user" ? "You" : "Genie"}
            </p>
            {m.toolCalls.map((call) => (
              <ToolCallRow key={call.id ?? call.name} call={call} />
            ))}
            {m.text ? (
              <MarkdownText text={m.text} />
            ) : sending ? (
              <div className="thinking" role="status" aria-label="Genie is thinking">
                <span className="thinking-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span>Genie is thinking{m.toolCalls.length > 0 ? " — doing the steps above now" : "…"}</span>
                <span className="thinking-bar" aria-hidden="true" />
              </div>
            ) : null}
            {m.orderId && !m.trackingStatus && <ConfettiLite key={`placed-${m.orderId}`} />}
            {m.orderId && (
              <button
                type="button"
                className="primary-btn msg-track"
                onClick={() => onTrack(m.orderId as string)}
              >
                <Bike size={20} strokeWidth={1.75} aria-hidden="true" /> Track this order
              </button>
            )}
          </div>
        ))}
        {sending && (
          <p className="muted small chat-typing" role="status">
            Working on it. Your diet and allergies are checked before anything is added.
          </p>
        )}
        {/* Quick replies sit inside the scroll, directly under the last
            message at every width (creative task 6); the empty band
            below them is the rest of the sheet, not a gap. */}
        {(options.length > 0 || awaitingYes) && !sending && (
          <fieldset className="quick-row">
            <legend className="sr-only">Quick replies</legend>
            {options.map((o) => (
              <button key={o.n} type="button" className="chip" onClick={() => submit(String(o.n))}>
                {o.n}. {o.label}
              </button>
            ))}
            {awaitingYes && (
              <>
                <button type="button" className="chip chip-yes" onClick={() => submit("yes")}>
                  <Check size={20} strokeWidth={1.75} aria-hidden="true" /> Yes, place the order
                </button>
                <button type="button" className="chip" onClick={() => submit("show my cart")}>
                  Not yet — show my cart
                </button>
              </>
            )}
          </fieldset>
        )}
      </div>

      <form
        className="chat-composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit(draft);
        }}
      >
        <label className="sr-only" htmlFor="chat-input">
          Message Genie
        </label>
        <textarea
          id="chat-input"
          ref={inputRef}
          value={draft}
          rows={1}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends; Shift+Enter keeps typing on a new line.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit(draft);
            }
          }}
          placeholder="e.g. add masala dosa"
          autoComplete="off"
          enterKeyHint="send"
          aria-describedby="chat-input-hint"
        />
        {voiceInput && (
          <button
            type="button"
            className={listening ? "secondary-btn mic-btn listening" : "secondary-btn mic-btn"}
            onClick={toggleListening}
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Speak your message"}
          >
            <Mic size={20} strokeWidth={1.75} aria-hidden="true" />
            {listening ? "Listening…" : "Speak"}
          </button>
        )}
        <button
          type="submit"
          className="primary-btn"
          disabled={sending || draft.trim() === ""}
          title={sending ? "Genie is replying" : draft.trim() === "" ? "Type a message first" : undefined}
        >
          <SendHorizontal size={20} strokeWidth={1.75} aria-hidden="true" /> Send
        </button>
      </form>
      <p className="chat-hint" id="chat-input-hint">
        {draft.trim() === "" ? "Type a message to enable Send · " : ""}Enter to send · Shift+Enter for a new
        line
      </p>
      {voiceError && (
        <p className="muted small" role="alert">
          {voiceError}
        </p>
      )}
    </section>
  );
}
