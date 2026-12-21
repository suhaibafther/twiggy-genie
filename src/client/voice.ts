/**
 * Voice ordering (Phase 5) via the Web Speech API, with text fallback.
 *
 * Honest browser limits: SpeechRecognition ships in Chrome/Edge
 * (desktop + Android) behind the webkit prefix, needs a secure context
 * (https or localhost) and microphone permission, and sends audio to
 * the browser vendor's speech service. Firefox and Safari do not
 * expose it reliably. So the mic button is rendered ONLY when the API
 * is detected; typing always works and chat never depends on voice.
 *
 * Safety: a spoken transcript is submitted through the exact same
 * message path as typed text, so a spoken "yes"/"haan" faces the same
 * clear-yes rules in server code. Voice adds no new confirmation path.
 *
 * The detection helpers take a window-like object so they are unit
 * testable without a browser.
 */

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export interface WindowLike {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  speechSynthesis?: {
    speak(utterance: unknown): void;
    cancel(): void;
  };
  SpeechSynthesisUtterance?: new (text: string) => { lang: string };
}

/** The recognition constructor if this browser has one, else null. */
export function speechRecognitionCtor(win: WindowLike): SpeechRecognitionCtor | null {
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function supportsVoiceInput(win: WindowLike): boolean {
  return speechRecognitionCtor(win) !== null;
}

export function supportsSpokenReplies(win: WindowLike): boolean {
  return Boolean(win.speechSynthesis && win.SpeechSynthesisUtterance);
}

/** Join final + interim transcripts from a recognition event. */
export function transcriptFromEvent(event: SpeechRecognitionEventLike): {
  finalText: string;
  interimText: string;
} {
  let finalText = "";
  let interimText = "";
  for (let i = event.resultIndex; i < event.results.length; i++) {
    const result = event.results[i];
    if (!result) continue;
    if (result.isFinal) finalText += result[0].transcript;
    else interimText += result[0].transcript;
  }
  return { finalText: finalText.trim(), interimText: interimText.trim() };
}
