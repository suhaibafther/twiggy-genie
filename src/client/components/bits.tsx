import { Minus, Plus, Star } from "lucide-react";
import { DIET_LABELS, type Diet } from "../types";

/** Small shared pieces: diet mark, stepper, original plate artwork. */

/**
 * Veg/non-veg mark: shape + word, never colour alone. Jain/veg/
 * eggetarian get a leaf-green square with a dot; non-veg a chilli
 * square with a triangle. The word beside it carries the meaning.
 */
export function DietMark({ diet }: { diet: Diet }) {
  const nonVeg = diet === "nonveg";
  return (
    <span className="diet-mark">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <rect
          x="1"
          y="1"
          width="14"
          height="14"
          rx="3"
          fill="none"
          stroke={nonVeg ? "#A61C14" : "#0B5D43"}
          strokeWidth="1.6"
        />
        {nonVeg ? (
          <path d="M8 4 L12 11.5 L4 11.5 Z" fill="#A61C14" />
        ) : (
          <circle cx="8" cy="8" r="3.2" fill="#0B5D43" />
        )}
      </svg>
      <span>{DIET_LABELS[diet]}</span>
    </span>
  );
}

export function Stepper({
  quantity,
  label,
  onChange,
  disabled,
}: {
  quantity: number;
  label: string;
  onChange: (quantity: number) => void;
  disabled?: boolean;
}) {
  if (quantity === 0) {
    return (
      <button
        type="button"
        className="add-btn"
        disabled={disabled}
        onClick={() => onChange(1)}
        aria-label={`Add ${label} to cart`}
      >
        <Plus size={16} strokeWidth={2.5} aria-hidden="true" /> Add
      </button>
    );
  }
  return (
    <fieldset className="stepper">
      <legend className="sr-only">Quantity of {label}</legend>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(quantity - 1)}
        aria-label={`Remove one ${label}`}
      >
        <Minus size={18} strokeWidth={2.5} aria-hidden="true" />
      </button>
      <span className="stepper-qty" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(quantity + 1)}
        aria-label={`Add one more ${label}`}
      >
        <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </fieldset>
  );
}

/**
 * Original SVG plate motif, tinted by cuisine. No stock photos, no
 * copied brand assets — a steel plate, a leaf and steam lines.
 */
export function PlateArt({ seed, label }: { seed: string; label: string }) {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) % 997;
  const accents = ["#0B5D43", "#9E174E", "#9A4A08"];
  const accent = accents[hash % accents.length] as string;
  const dots = [0, 1, 2, 3, 4].map((i) => ({
    cx: 26 + ((hash >> (i + 2)) % 44),
    cy: 30 + ((hash >> (i + 5)) % 34),
    r: 3 + ((hash >> i) % 4),
  }));
  return (
    <svg className="plate-art" viewBox="0 0 96 96" role="img" aria-label={label}>
      <defs>
        <linearGradient id={`plate-bg-${hash}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#073B2C" />
          <stop offset="100%" stopColor={accent} />
        </linearGradient>
      </defs>
      <rect width="96" height="96" fill={`url(#plate-bg-${hash})`} />
      <circle cx="48" cy="52" r="34" fill="#FFFFFF" stroke="#152321" strokeOpacity="0.4" strokeWidth="3" />
      <circle cx="48" cy="52" r="25" fill="none" stroke={accent} strokeWidth="4" />
      {dots.map((d) => (
        <circle key={`${d.cx}-${d.cy}-${d.r}`} cx={d.cx} cy={d.cy} r={d.r} fill={accent} />
      ))}
      <path
        d="M38 18 q3 -6 0 -11 M48 18 q3 -6 0 -11 M58 18 q3 -6 0 -11"
        fill="none"
        stroke="#FBF6EC"
        strokeOpacity="0.85"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M66 70 q12 -2 14 -14 q-12 2 -14 14 Z" fill="#0B5D43" />
    </svg>
  );
}

export function StarRating({ rating }: { rating: number }) {
  return (
    <span className="rating rating-pill">
      <Star size={13} strokeWidth={2.5} fill="currentColor" aria-hidden="true" />
      <span className="price">{rating.toFixed(1)}</span>
      <span className="sr-only">rated {rating.toFixed(1)} out of 5</span>
    </span>
  );
}
