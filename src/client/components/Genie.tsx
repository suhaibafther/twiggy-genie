/**
 * Original genie mascot (creative extra): a friendly genie rising out
 * of the steel tiffin, drawn from scratch in the house palette —
 * deep, leaf, turmeric, copper, beet and cream, flat fills, bold
 * shapes, no gradients. The wrapped turban with its beet plume, the
 * chin beard and the smoke-swirl tail are this brand's own design;
 * nothing is copied from any film genie, and the vessel is our
 * tiffin, not a lamp.
 *
 * Motion: a gentle float, drifting smoke curls and a slow wave,
 * transform/opacity only. This ambient loop is a deliberate,
 * documented exception to the motion rules (brand delight in the
 * hero — see docs/design/MOTION.md); under prefers-reduced-motion
 * every animation stops and the final state stays visible.
 *
 * Decorative: aria-hidden in both uses. In the hero the tiffin
 * figure already carries the label (which names the genie); in chat
 * the "Genie" heading beside the avatar does the naming, so the art
 * never announces itself twice.
 */
export function GenieArt({ variant = "hero" }: { variant?: "hero" | "avatar" }) {
  const avatar = variant === "avatar";
  return (
    <svg
      className={avatar ? "genie-art genie-art-avatar" : "genie-art genie-float"}
      viewBox={avatar ? "84 0 92 108" : "0 0 260 216"}
      aria-hidden="true"
      focusable="false"
    >
      {/* smoke puffs drifting beside the tail */}
      <g className="genie-smoke genie-smoke-a" fill="#0b5d43" fillOpacity="0.4">
        <circle cx="76" cy="172" r="10" />
        <circle cx="60" cy="186" r="6.5" />
      </g>
      <g className="genie-smoke genie-smoke-b" fill="#0b5d43" fillOpacity="0.35">
        <circle cx="186" cy="166" r="9" />
        <circle cx="201" cy="179" r="6" />
      </g>
      {/* smoke tail narrowing into the tiffin lid */}
      <path
        d="M96 144 C90 174 110 190 130 214 C150 190 170 174 164 144 C150 158 110 158 96 144 Z"
        fill="#0b5d43"
      />
      <path
        d="M130 200 c-16 -2 -21 -18 -9 -27 c9 -7 20 0 18 11 c-2 8 -12 10 -15 3"
        fill="none"
        stroke="#fbf6ec"
        strokeOpacity="0.55"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      {/* torso: deep vest over a cream chest, turmeric sash */}
      <path
        d="M82 118 C82 148 96 161 130 163 C164 161 178 148 178 118 C178 104 156 96 130 96 C104 96 82 104 82 118 Z"
        fill="#073b2c"
      />
      <path d="M108 100 L130 142 L152 100 C143 96 117 96 108 100 Z" fill="#fbf6ec" />
      <path d="M92 141 L168 126 L169 141 L96 156 Z" fill="#f0b429" />
      <circle cx="130" cy="127" r="6" fill="#9a4a08" stroke="#073b2c" strokeWidth="2" />
      <circle cx="99" cy="117" r="4" fill="#f0b429" />
      <circle cx="161" cy="117" r="4" fill="#f0b429" />
      {/* welcoming arms over the vest: one presenting toward the
          heading, one waving; turmeric shoulder discs join them */}
      <path d="M94 122 L52 106" stroke="#073b2c" strokeWidth="26" strokeLinecap="round" />
      <circle cx="43" cy="103" r="15" fill="#fbf6ec" stroke="#073b2c" strokeWidth="3.5" />
      <circle cx="55" cy="114" r="6" fill="#fbf6ec" stroke="#073b2c" strokeWidth="3.5" />
      <g className="genie-wave">
        <path d="M166 120 L205 89" stroke="#073b2c" strokeWidth="26" strokeLinecap="round" />
        <circle cx="214" cy="81" r="15" fill="#fbf6ec" stroke="#073b2c" strokeWidth="3.5" />
        <path
          d="M205 68 L200 57 M215 66 L215 54 M225 69 L231 58"
          stroke="#073b2c"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </g>
      <circle cx="90" cy="119" r="10" fill="#f0b429" stroke="#073b2c" strokeWidth="3" />
      <circle cx="170" cy="117" r="10" fill="#f0b429" stroke="#073b2c" strokeWidth="3" />
      {/* neck and head */}
      <rect x="119" y="90" width="22" height="16" fill="#fbf6ec" />
      <circle cx="92" cy="76" r="10" fill="#fbf6ec" stroke="#073b2c" strokeWidth="3.5" />
      <circle cx="168" cy="76" r="10" fill="#fbf6ec" stroke="#073b2c" strokeWidth="3.5" />
      <circle cx="168" cy="90" r="5.5" fill="none" stroke="#9a4a08" strokeWidth="3.5" />
      <ellipse cx="130" cy="70" rx="38" ry="40" fill="#fbf6ec" stroke="#073b2c" strokeWidth="3.5" />
      {/* chin beard framing the smile */}
      <path d="M99 86 C106 110 154 110 161 86 C152 101 108 101 99 86 Z" fill="#073b2c" />
      <ellipse cx="104" cy="84" rx="8" ry="5" fill="#9a4a08" fillOpacity="0.4" />
      <ellipse cx="156" cy="84" rx="8" ry="5" fill="#9a4a08" fillOpacity="0.4" />
      <path d="M116 88 Q130 99 144 88" fill="none" stroke="#0e1f1a" strokeWidth="4" strokeLinecap="round" />
      <path d="M130 73 Q138 82 129 85" fill="none" stroke="#9a4a08" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="115" cy="70" r="4" fill="#0e1f1a" />
      <circle cx="145" cy="70" r="4" fill="#0e1f1a" />
      <circle cx="116.5" cy="68.5" r="1.4" fill="#ffffff" />
      <circle cx="146.5" cy="68.5" r="1.4" fill="#ffffff" />
      <path
        d="M106 60 Q115 54 124 60 M136 60 Q145 54 154 60"
        fill="none"
        stroke="#073b2c"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* wrapped turban: leaf cloth, turmeric band, copper jewel,
          beet plume */}
      <path
        d="M154 16 C170 0 189 -1 197 5 C189 19 170 26 156 23 Z"
        fill="#9e174e"
        stroke="#073b2c"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <circle cx="130" cy="11" r="10" fill="#0b5d43" stroke="#073b2c" strokeWidth="3.5" />
      <path
        d="M88 52 C86 20 108 5 130 5 C152 5 174 20 172 52 C154 40 106 40 88 52 Z"
        fill="#0b5d43"
        stroke="#073b2c"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M96 37 C114 26 146 26 164 37 M105 22 C118 15 142 15 155 22"
        fill="none"
        stroke="#073b2c"
        strokeOpacity="0.45"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M88 52 C106 40 154 40 172 52 L170 63 C152 52 108 52 90 63 Z"
        fill="#f0b429"
        stroke="#073b2c"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <circle cx="130" cy="49" r="7.5" fill="#9a4a08" stroke="#073b2c" strokeWidth="2.5" />
      <circle cx="130" cy="49" r="2.6" fill="#fbf6ec" />
    </svg>
  );
}
