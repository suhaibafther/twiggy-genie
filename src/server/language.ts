/**
 * Hinglish + Tanglish understanding for the rule-based agent (Phase 5).
 *
 * Roman-script Hindi/Tamil mixed with English, the way people actually
 * type: "2 masala dosa add karo", "rendu dosa add pannunga",
 * "order eppadi irukku", "haan", "vendaam".
 *
 * Safety shape is unchanged: a confirmation is still only a clear,
 * complete yes (exact whole-message match). Edit words (lekin/par/
 * magar, aana/aanal), question words (kya/kitna, eppadi/evlo) and a
 * trailing "?" therefore never confirm, in any language. The LLM mode
 * benefits automatically (the model reads these languages); these
 * rules are what the deterministic fallback and the evals prove.
 */

/** Number words: English + Hinglish + Tanglish. */
export const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  // Hinglish
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  // Tanglish (oru/onnu = 1, rendu = 2, moonu = 3, naalu = 4, anju = 5)
  oru: 1,
  onnu: 1,
  rendu: 2,
  moonu: 3,
  naalu: 4,
  nalu: 4,
  anju: 5,
  aaru: 6,
};

const NUMBER_WORD = Object.keys(NUMBER_WORDS).join("|");

/**
 * A clear, complete yes — the whole message, nothing else. Hinglish:
 * haan / haan ji / theek hai / bilkul. Tanglish: aama / aamam / sari /
 * seri. Anything with an edit, a question or a "but" (lekin, aana…)
 * fails this exact match and can never place an order.
 */
const CLEAR_YES =
  /^(yes|yeah|yep|yup|confirm|confirmed|place it|place the order|go ahead|ok|okay|sure|please do|do it|haan|haan ji|han|theek hai|thik hai|bilkul|aama|aamam|sari|seri|ok pannunga|ok karo)( please)?[.!]?$/;

export function isClearYes(message: string): boolean {
  return CLEAR_YES.test(message.trim().toLowerCase());
}

/** A clear no: nahi/nahin (Hinglish), vendaam/illa (Tanglish). */
const CLEAR_NO = /^(no|nope|nahi|nahin|nahi chahiye|vendaam|vendam|venda|illa|illai|illa pa)[.!]?$/;

export function isClearNo(message: string): boolean {
  return CLEAR_NO.test(message.trim().toLowerCase());
}

/** Words that mean "but" — an edit is coming, never a confirmation. */
export const BUT_WORDS = /\b(but|lekin|par|magar|aana|aanal|aanaal)\b/;

/** Question openers in all three languages. */
export const QUESTION_WORDS = /^(how much|what|why|when|kya|kitna|kitne|kab|eppadi|evlo|enna|eppo|enga)\b/;

export type LanguageIntent =
  | { kind: "add"; query: string; quantity: number }
  | { kind: "remove"; query: string }
  | { kind: "preview" }
  | { kind: "track" }
  | { kind: "cancel" }
  | { kind: "cart" }
  | { kind: "search" }
  | { kind: "no" };

/** Strip filler so the dish query is just the dish name. */
function cleanQuery(raw: string): string {
  return raw
    .replace(/[.!?]+$/, "")
    .replace(/\b(please|pls|ji|pa|da|di|lekin|magar|aana|aanal|but)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseQuantity(raw: string | undefined): number {
  if (!raw) return 1;
  return NUMBER_WORDS[raw] ?? Number(raw) ?? 1;
}

/**
 * Recognise a Hinglish/Tanglish ordering intent, or null if the
 * message is plain English (the existing rule branches handle it).
 * Dish names stay in English in the catalog, so queries are the words
 * around the Hinglish/Tanglish verbs.
 */
export function parseLanguageIntent(rawText: string): LanguageIntent | null {
  const text = rawText
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "");

  if (isClearNo(text)) return { kind: "no" };

  // Track: "order eppadi irukku", "order kahan hai", "status batao".
  if (
    /\border (eppadi|enga|eppo)\b/.test(text) ||
    /\border kahan\b/.test(text) ||
    /\b(status|tracking) (batao|bata|kaattunga|kattunga|sollunga)\b/.test(text) ||
    /\beppadi irukku\b/.test(text)
  ) {
    return { kind: "track" };
  }

  // Cancel: "order cancel karo", "cancel pannidu/pannunga".
  if (/\bcancel (karo|kar do|pannunga|pannidu|pannu)\b/.test(text)) return { kind: "cancel" };

  // Preview/checkout: "order confirm karo", "checkout pannunga",
  // "bill dikhao". Note: this asks for a preview; placing still needs
  // a later clear yes ("haan"/"aama"/"yes").
  if (
    /\b(order confirm|confirm) (karo|kar do|pannunga|pannu)\b/.test(text) ||
    /\bcheckout (karo|pannunga|pannu)\b/.test(text) ||
    /\b(bill|total) (dikhao|dikhado|kaattunga|kattunga)\b/.test(text)
  ) {
    return { kind: "preview" };
  }

  // Cart: "cart dikhao", "cart la enna irukku", "cart mein kya hai".
  if (
    /\bcart (dikhao|dikhado|kaattunga|kattunga)\b/.test(text) ||
    /\bcart (la|mein|me) (enna|kya)\b/.test(text)
  ) {
    return { kind: "cart" };
  }

  // Search: "restaurants dikhao/kaattunga", "khana dikhao".
  if (/\b(restaurants?|khana|sapadu|saapadu) (dikhao|dikhado|kaattunga|kattunga)\b/.test(text)) {
    return { kind: "search" };
  }

  // Remove a named dish: "dosa remove karo/hata do",
  // "dosa eduthudunga/neekunga", "dosa vendaam".
  const remove = text.match(
    /^(?:ok |haan |aama )?(.+?) (?:remove karo|remove kar do|hata do|hatao|eduthudunga|eduthudu|neekunga|neeku|vendaam|vendam)$/,
  );
  if (remove?.[1] && !/^(order|cart)$/.test(remove[1].trim())) {
    return { kind: "remove", query: cleanQuery(remove[1]) };
  }

  // Add, verb last: "2 masala dosa add karo", "rendu dosa add pannunga",
  // "masala dosa daal do", "idli venum", "mujhe dosa chahiye".
  const addLast = text.match(
    new RegExp(
      `^(?:mujhe |enakku |enaku )?(?:(\\d+|${NUMBER_WORD}) )?(.+?) (?:add karo|add kar do|add pannunga|add pannu|daal do|dal do|venum|chahiye|kudunga|kudu)$`,
    ),
  );
  if (addLast?.[2]) {
    return { kind: "add", query: cleanQuery(addLast[2]), quantity: parseQuantity(addLast[1]) };
  }

  // Add, verb first: "add karo 2 masala dosa" (less common, still seen).
  const addFirst = text.match(new RegExp(`^(?:add karo|add pannunga) (?:(\\d+|${NUMBER_WORD}) )?(.+)$`));
  if (addFirst?.[2]) {
    return { kind: "add", query: cleanQuery(addFirst[2]), quantity: parseQuantity(addFirst[1]) };
  }

  return null;
}
