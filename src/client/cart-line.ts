import type { CartItem } from "./types.js";
import { rupees } from "./types.js";

/**
 * The only text a cart line may show (fix round v3): dish name,
 * variant label when the dataset has a real one, and unit price.
 * Prep time, rating, cuisine and restaurant never appear here;
 * the restaurant is named once in the cart header instead.
 * Quantity control and line total sit beside this text.
 */
export function cartLineText(item: Pick<CartItem, "name" | "variant_label" | "unit_price">): string[] {
  return [item.name, item.variant_label ?? "", `${rupees(item.unit_price)} each`].filter(
    (part) => part.length > 0,
  );
}
