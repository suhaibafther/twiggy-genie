import type { Profile } from "./types.js";

const DIET_WORDS: Record<Profile["diet"], string> = {
  jain: "Jain",
  veg: "Veg",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

/** Plain guarantee under the heading (creative task 5), replacing the
 *  "Guardrail-checked ordering" eyebrow: the benefit in sentence
 *  case, built from the visitor's own diet and allergies. */
export function guaranteeLine(profile: Profile): string {
  const diet = DIET_WORDS[profile.diet].toLowerCase();
  if (profile.allergens.length === 0) {
    return `Your ${diet} diet is checked before anything goes in your cart.`;
  }
  const names = profile.allergens.map((a: string) => a.replaceAll("_", " "));
  const list =
    names.length === 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const noun = names.length === 1 ? "allergy" : "allergies";
  return `Your ${diet} diet and ${list} ${noun} are checked before anything goes in your cart.`;
}
