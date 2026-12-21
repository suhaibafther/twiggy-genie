import { useEffect, useRef, useState } from "react";
import type { AgentMode, ChatMessage, ToolCallLine } from "../types";
import {
  type SpeechRecognitionLike,
  speechRecognitionCtor,
  supportsSpokenReplies,
  supportsVoiceInput,
  transcriptFromEvent,
  type WindowLike,
} from "../voice";

const MODE_LABELS: Record<AgentMode, string> = {
  llm: "LLM mode",
  "rule-based": "Rule-based mode",
  fallback: "Fallback mode (LLM unavailable)",
};

/** Plain-English label for a tool call; raw args expand underneath. */
function toolLabel(call: ToolCallLine): string {
  const arg = (key: string) => (typeof call.args[key] === "string" ? (call.args[key] as string) : "");
  switch (call.name) {
    case "search_restaurants":
      return `Searched restaurants${arg("cuisine") ? ` for ${arg("cuisine")}` : ""}`;
    case "get_menu":
      return "Read a restaurant menu";
    case "add_to_cart":
      return "Added a dish to your cart";
    case "set_quantity":
      return "Changed a quantity in your cart";
    case "view_cart":
      return "Checked your cart";
    case "preview_order":
      return "Previewed the order total for your approval";
    case "place_order":
      return "Placed the order after your yes";
    case "track_order":
      return "Checked the order status";
    case "cancel_order":
      return "Cancelled the order";
    default:
      return `Used ${call.name.replaceAll("_", " ")}`;
  }
}

function ToolCallRow({ call }: { call: ToolCallLine }) {
  return (
    <details className="tool-call">
      <summary>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M5 12.5 L10 17.5 L19 6.5"
            fill="none"
            stroke="#0F6B4F"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {toolLabel(call)}
      </summary>
      <pre>{JSON.stringify({ tool: call.name, args: call.args }, null, 2)}</pre>
    </details>
  );
}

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
  const scrollRef = useRef<HTMLDivElement>(null);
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
          <h1>Genie</h1>
          <p className="muted small">Ask for a dish, edit your cart, or say checkout.</p>
        </div>
        <span className="mode-badge" role="status">
          {mode ? MODE_LABELS[mode] : "Ready"}
        </span>
        {spokenReplies && (
          <label className="check-label small">
            <input
              type="checkbox"
              checked={speakReplies}
              onChange={(e) => setSpeakReplies(e.target.checked)}
            />
            Speak replies
          </label>
        )}
      </header>

      <div className="chat-scroll" ref={scrollRef} role="log" aria-live="polite" aria-label="Conversation">
        {messages.length === 0 && (
          <div className="chat-welcome">
            <p>
              Try <strong>“add 2 masala dosa”</strong>, <strong>“2 masala dosa add karo”</strong>,{" "}
              <strong>“rendu dosa add pannunga”</strong>, or <strong>“checkout”</strong> when your cart looks
              right. I will always preview the full total and wait for your clear yes before ordering.
            </p>
          </div>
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
            <p className="msg-text">{m.text || (sending ? "…" : "")}</p>
            {m.orderId && (
              <button
                type="button"
                className="primary-btn msg-track"
                onClick={() => onTrack(m.orderId as string)}
              >
                Track this order
              </button>
            )}
          </div>
        ))}
        {sending && <p className="muted small chat-typing">Genie is working…</p>}
      </div>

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
                Yes, place the order
              </button>
              <button type="button" className="chip" onClick={() => submit("show my cart")}>
                Not yet — show my cart
              </button>
            </>
          )}
        </fieldset>
      )}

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
        <input
          id="chat-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="e.g. add masala dosa"
          autoComplete="off"
          enterKeyHint="send"
        />
        {voiceInput && (
          <button
            type="button"
            className={listening ? "secondary-btn mic-btn listening" : "secondary-btn mic-btn"}
            onClick={toggleListening}
            aria-pressed={listening}
            aria-label={listening ? "Stop voice input" : "Speak your message"}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
              <path
                d="M5 11a7 7 0 0 0 14 0M12 18v3"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {listening ? "Listening…" : "Speak"}
          </button>
        )}
        <button type="submit" className="primary-btn" disabled={sending || draft.trim() === ""}>
          Send
        </button>
      </form>
      {voiceError && (
        <p className="muted small" role="alert">
          {voiceError}
        </p>
      )}
    </section>
  );
}
