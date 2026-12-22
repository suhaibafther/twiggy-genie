/**
 * The steel tiffin signature, shared by the home hero and the cart
 * header (creative task 7): one SVG, two sizes. One tier per cart
 * item, up to four, then a "+N more" label, so the hero and the cart
 * always show the same stack. Tier bands are the palette in order:
 * turmeric, leaf, beet, copper. The clasp sits shut on the hero; in
 * the cart it swings shut only when an order is confirmed. A newly
 * added tier drops in (280ms, transform/opacity); reduced motion
 * shows the final state.
 */
const TIER_BANDS = ["#f0b429", "#0b5d43", "#9e174e", "#9a4a08"];

export function TiffinArt({
  count,
  width,
  claspClosed = true,
  className = "tiffin",
  ariaLabel,
}: {
  count: number;
  width: number;
  claspClosed?: boolean;
  className?: string;
  ariaLabel: string;
}) {
  const tiers = Math.min(count, 4);
  const extra = count - tiers;
  const tierHeight = 30;
  const lidY = 44;
  const tiersY = lidY + 22;
  const height = tiersY + Math.max(tiers, 1) * tierHeight + 10;
  return (
    <figure className={className} aria-label={ariaLabel}>
      <svg
        viewBox={`0 0 180 ${height}`}
        width={width}
        height={Math.round((width * height) / 180)}
        aria-hidden="true"
        focusable="false"
      >
        {/* handle */}
        <path
          d="M58 46 Q90 4 122 46"
          fill="none"
          stroke="#0e1f1a"
          strokeOpacity="0.55"
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* lid */}
        <rect
          x="34"
          y={lidY}
          width="112"
          height="18"
          rx="9"
          fill="#ffffff"
          stroke="#0e1f1a"
          strokeOpacity="0.35"
          strokeWidth="2"
        />
        {tiers === 0 ? (
          <rect
            x="34"
            y={tiersY}
            width="112"
            height={tierHeight - 4}
            rx="9"
            fill="#eef3f0"
            stroke="#0e1f1a"
            strokeOpacity="0.25"
            strokeWidth="2"
            strokeDasharray="7 6"
          />
        ) : (
          Array.from({ length: tiers }, (_, i) => (
            <g
              key={`tier-${count}-${["top", "second", "third", "bottom"][i]}`}
              className={i === tiers - 1 ? "tiffin-tier-new" : undefined}
            >
              <rect
                x="34"
                y={tiersY + i * tierHeight}
                width="112"
                height={tierHeight - 4}
                rx="9"
                fill="#ffffff"
                stroke="#0e1f1a"
                strokeOpacity="0.35"
                strokeWidth="2"
              />
              <rect
                x="34"
                y={tiersY + i * tierHeight}
                width="112"
                height="9"
                rx="4.5"
                fill={TIER_BANDS[i]}
                fillOpacity="0.75"
              />
            </g>
          ))
        )}
        {/* clasp: shut on the hero; in the cart it closes on a
            confirmed order */}
        <g className={claspClosed ? "tiffin-clasp-closed" : "tiffin-clasp"}>
          <rect x="81" y={lidY - 7} width="18" height="32" rx="6" fill="#073b2c" />
          <circle cx="90" cy={lidY + 16} r="4.5" fill="#ffffff" />
        </g>
      </svg>
      {extra > 0 && <figcaption className="tiffin-more">+{extra} more</figcaption>}
    </figure>
  );
}
