import { Minus, Plus, Star } from "lucide-react";
import type { CSSProperties } from "react";
import { DIET_LABELS, type Diet } from "../types";

/** Small shared pieces: diet mark, stepper, confetti, star rating.
 *  Dish/restaurant artwork lives in FoodArt.tsx. */

/**
 * Veg/non-veg mark: shape + word, never colour alone. Jain/veg/
 * eggetarian get a leaf-green square with a dot (leaf = veg);
 * non-veg a copper square with a triangle (chilli is reserved
 * for blocks/errors). The word beside it carries the meaning.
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
          stroke={nonVeg ? "#9A4A08" : "#0B5D43"}
          strokeWidth="1.6"
        />
        {nonVeg ? (
          <path d="M8 4 L12 11.5 L4 11.5 Z" fill="#9A4A08" />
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
  disabledReason,
}: {
  quantity: number;
  label: string;
  onChange: (quantity: number) => void;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const reason = disabled ? disabledReason : undefined;
  if (quantity === 0) {
    return (
      <button
        type="button"
        className="add-btn"
        disabled={disabled}
        title={reason}
        onClick={() => onChange(1)}
        aria-label={`Add ${label} to cart`}
      >
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> Add
      </button>
    );
  }
  return (
    <fieldset className="stepper">
      <legend className="sr-only">Quantity of {label}</legend>
      <button
        type="button"
        disabled={disabled}
        title={reason}
        onClick={() => onChange(quantity - 1)}
        aria-label={`Remove one ${label}`}
      >
        <Minus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      <span className="stepper-qty" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        disabled={disabled}
        title={reason}
        onClick={() => onChange(quantity + 1)}
        aria-label={`Add one more ${label}`}
      >
        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </fieldset>
  );
}

/**
 * Order-success confetti-lite: CSS-only pieces bursting once on mount.
 * Deterministic offsets (no Math.random, no layout shift: the layer is
 * absolutely positioned and pointer-transparent). Hidden entirely under
 * prefers-reduced-motion. Decorative, so aria-hidden.
 */
const CONFETTI_COLOURS = ["#F0B429", "#073B2C", "#9A4A08", "#E0651F", "#2E86AB", "#F6C453"];

export function ConfettiLite() {
  const pieces = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * Math.PI * 2;
    const dist = 74 + ((i * 37) % 64);
    return {
      key: `confetti-${i}`,
      x: Math.round(Math.cos(angle) * dist),
      y: Math.round(Math.sin(angle) * dist * 0.72 - 26),
      rotate: ((i * 53) % 340) - 170,
      delay: (i % 6) * 12,
      colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length] as string,
      round: i % 3 === 0,
    };
  });
  return (
    <span className="confetti" aria-hidden="true">
      {pieces.map((piece) => (
        <i
          key={piece.key}
          className={piece.round ? "confetti-piece confetti-round" : "confetti-piece"}
          style={
            {
              background: piece.colour,
              animationDelay: `${piece.delay}ms`,
              "--confetti-x": `${piece.x}px`,
              "--confetti-y": `${piece.y}px`,
              "--confetti-r": `${piece.rotate}deg`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

export function StarRating({ rating }: { rating: number }) {
  return (
    <span className="rating rating-pill">
      <Star size={16} strokeWidth={1.75} fill="currentColor" aria-hidden="true" />
      <span className="price">{rating.toFixed(1)}</span>
      <span className="sr-only">rated {rating.toFixed(1)} out of 5</span>
    </span>
  );
}
