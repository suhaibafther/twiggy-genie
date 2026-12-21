import {
  Apple,
  Bacon,
  Beef,
  Beer,
  CakeSlice,
  Candy,
  Carrot,
  Cheese,
  ChefHat,
  Cherry,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Dessert,
  Donut,
  Drumstick,
  EggFried,
  Fish,
  Flame,
  Grape,
  Ham,
  IceCreamCone,
  Leaf,
  Martini,
  Milk,
  Nut,
  Pizza,
  Popcorn,
  Salad,
  Sandwich,
  Shell,
  Shrimp,
  Soup,
  UtensilsCrossed,
  Vegan,
  Wheat,
  Wine,
} from "lucide-react";
import { useId, useState } from "react";

/**
 * Premium generated food art. The seed catalogue has no dish photos, so
 * every restaurant/dish gets a deterministic, cuisine-aware plate
 * illustration instead of a grey placeholder: layered radial-gradient
 * plate with concentric rings and a rim highlight, a plated motif
 * (mound / folded crepe / discs / bowl), garnish speckles, a dot-and-arc
 * pattern, steam wisps for hot dishes, and a central Lucide food icon.
 * If the server ever sends image_url it wins, with this art as the
 * onError fallback. Purely decorative: aria-hidden, alt="".
 */

export type FoodPaletteKey =
  | "amberCream"
  | "saffron"
  | "spiced"
  | "grill"
  | "redTeal"
  | "tomatoBasil"
  | "ocean"
  | "berry"
  | "wheat"
  | "brew"
  | "cool"
  | "leaf";

export type FoodMotif = "mound" | "fold" | "discs" | "bowl";

export interface FoodArtSpec {
  palette: FoodPaletteKey;
  icon: string;
  hueShift: number;
  rotation: number;
  hot: boolean;
  motif: FoodMotif;
}

interface Palette {
  bg: [string, string];
  glow: string;
  plate: [string, string];
  plateEdge: string;
  well: string;
  food: [string, string];
  accent: string;
  garnish: string;
  herb: string;
  icon: string;
  pattern: string;
}

/** Palettes stay inside the house system (deep green / leaf / cream /
 *  copper / amber) while letting each cuisine read at a glance. */
const PALETTES: Record<FoodPaletteKey, Palette> = {
  amberCream: {
    bg: ["#8A5A12", "#5C3A08"],
    glow: "#F0B429",
    plate: ["#FFFDF6", "#F3E7CB"],
    plateEdge: "#D9C08A",
    well: "#FBF3DE",
    food: ["#F6C453", "#D98E1B"],
    accent: "#9E174E",
    garnish: "#FFF6DE",
    herb: "#0B5D43",
    icon: "#5C3A08",
    pattern: "#F6C453",
  },
  saffron: {
    bg: ["#7A2E0E", "#4A1B06"],
    glow: "#F59E0B",
    plate: ["#FFFDF6", "#F5E3C8"],
    plateEdge: "#D9A45B",
    well: "#FBEED3",
    food: ["#F59E0B", "#B45309"],
    accent: "#9E174E",
    garnish: "#FFE9B8",
    herb: "#14532D",
    icon: "#FFF7E0",
    pattern: "#FBBF24",
  },
  spiced: {
    bg: ["#6D1F12", "#3F1008"],
    glow: "#E0651F",
    plate: ["#FFFDF6", "#F3E2D3"],
    plateEdge: "#C98B5E",
    well: "#FAEBDD",
    food: ["#E0651F", "#9A3412"],
    accent: "#F0B429",
    garnish: "#FFE3C2",
    herb: "#0B5D43",
    icon: "#FFF3E4",
    pattern: "#F0B429",
  },
  grill: {
    bg: ["#4A1F16", "#2A110B"],
    glow: "#E0651F",
    plate: ["#FFFDF6", "#EFE0D2"],
    plateEdge: "#B98A6B",
    well: "#F7E9DC",
    food: ["#C2542B", "#7C2D12"],
    accent: "#F0B429",
    garnish: "#FFD9A8",
    herb: "#2F7D4F",
    icon: "#FFEEDD",
    pattern: "#F0B429",
  },
  redTeal: {
    bg: ["#0B4F4A", "#06302C"],
    glow: "#2DD4BF",
    plate: ["#FFFDF6", "#E4EFEA"],
    plateEdge: "#9FC4B8",
    well: "#EFF6F1",
    food: ["#D64541", "#8F1D1D"],
    accent: "#F0B429",
    garnish: "#FFE1C9",
    herb: "#0F766E",
    icon: "#FFF1E6",
    pattern: "#5EEAD4",
  },
  tomatoBasil: {
    bg: ["#5E2413", "#381408"],
    glow: "#E4572E",
    plate: ["#FFFDF6", "#F1E6D2"],
    plateEdge: "#C9A877",
    well: "#FAF0DC",
    food: ["#E4572E", "#9A2A12"],
    accent: "#F6C453",
    garnish: "#FFE9C9",
    herb: "#1E7A46",
    icon: "#FFF4E0",
    pattern: "#F6C453",
  },
  ocean: {
    bg: ["#0B3D5C", "#062238"],
    glow: "#38BDF8",
    plate: ["#FFFFFF", "#DCEBF2"],
    plateEdge: "#93B8CC",
    well: "#EAF3F8",
    food: ["#2E86AB", "#14506E"],
    accent: "#F0B429",
    garnish: "#D8F1FF",
    herb: "#0B5D43",
    icon: "#EAF7FF",
    pattern: "#7DD3FC",
  },
  berry: {
    bg: ["#5E1230", "#38091C"],
    glow: "#E84E8A",
    plate: ["#FFFDF8", "#F6E3EA"],
    plateEdge: "#D8A7BC",
    well: "#FBEDF2",
    food: ["#C2185B", "#7D113D"],
    accent: "#F6C453",
    garnish: "#FFD6E7",
    herb: "#2F7D4F",
    icon: "#FFEAF3",
    pattern: "#F9A8C9",
  },
  wheat: {
    bg: ["#7A4A16", "#4A2A08"],
    glow: "#F0B429",
    plate: ["#FFFDF6", "#F2E4C4"],
    plateEdge: "#D3B078",
    well: "#FAF0D8",
    food: ["#E3A63C", "#A96A14"],
    accent: "#9E174E",
    garnish: "#FFF0CE",
    herb: "#0B5D43",
    icon: "#FFF6DE",
    pattern: "#F6C453",
  },
  brew: {
    bg: ["#4A2C17", "#2C1A0C"],
    glow: "#D99A4E",
    plate: ["#FFFDF6", "#EDDFC9"],
    plateEdge: "#BE9A6E",
    well: "#F6ECDA",
    food: ["#A9713B", "#6B3F1D"],
    accent: "#F0B429",
    garnish: "#F3DDBB",
    herb: "#0B5D43",
    icon: "#FFF3DE",
    pattern: "#E3B877",
  },
  cool: {
    bg: ["#0E4A5E", "#072E3B"],
    glow: "#22D3EE",
    plate: ["#FFFFFF", "#DDEEF0"],
    plateEdge: "#94BEC4",
    well: "#EAF4F5",
    food: ["#1B9AAA", "#0E6B7A"],
    accent: "#F6C453",
    garnish: "#D9F7FA",
    herb: "#0B5D43",
    icon: "#EAFBFD",
    pattern: "#67E8F9",
  },
  leaf: {
    bg: ["#0B5D43", "#073B2C"],
    glow: "#34D399",
    plate: ["#FFFDF6", "#E6EFE3"],
    plateEdge: "#A8C4AC",
    well: "#F0F5E9",
    food: ["#2F9E63", "#14663E"],
    accent: "#F0B429",
    garnish: "#E4F5D8",
    herb: "#0B3D2A",
    icon: "#F2FBEC",
    pattern: "#F0B429",
  },
};

interface Rule {
  keywords: string[];
  palette: FoodPaletteKey;
  icon: string;
  hot: boolean;
  motif: FoodMotif;
}

/** Ordered most-specific first: a dish name beats its cuisine, so
 *  "Masala Dosa" stays amber-cream even at a North Indian place. */
const RULES: Rule[] = [
  {
    keywords: ["ice cream", "icecream", "kulfi", "falooda", "sundae", "gelato"],
    palette: "berry",
    icon: "IceCreamCone",
    hot: false,
    motif: "mound",
  },
  { keywords: ["pancake", "waffle"], palette: "wheat", icon: "Croissant", hot: true, motif: "discs" },
  {
    keywords: ["cake", "pastry", "brownie", "muffin", "cupcake", "cheesecake", "tiramisu"],
    palette: "berry",
    icon: "CakeSlice",
    hot: false,
    motif: "mound",
  },
  { keywords: ["cookie", "biscuit"], palette: "wheat", icon: "Cookie", hot: false, motif: "discs" },
  { keywords: ["donut", "doughnut"], palette: "berry", icon: "Donut", hot: false, motif: "discs" },
  {
    keywords: [
      "dessert",
      "sweet",
      "gulab",
      "rasmalai",
      "rasgulla",
      "kheer",
      "halwa",
      "jalebi",
      "laddu",
      "ladoo",
      "mithai",
      "payasam",
      "kesari",
      "mysore pak",
    ],
    palette: "berry",
    icon: "Dessert",
    hot: false,
    motif: "discs",
  },
  {
    keywords: ["candy", "lollipop", "chocolate"],
    palette: "berry",
    icon: "Candy",
    hot: false,
    motif: "mound",
  },
  { keywords: ["popcorn"], palette: "wheat", icon: "Popcorn", hot: true, motif: "mound" },
  {
    keywords: ["coffee", "cappuccino", "latte", "espresso", "filter kaapi", "kaapi", "chai", "tea"],
    palette: "brew",
    icon: "Coffee",
    hot: true,
    motif: "bowl",
  },
  { keywords: ["beer"], palette: "brew", icon: "Beer", hot: false, motif: "mound" },
  { keywords: ["wine"], palette: "berry", icon: "Wine", hot: false, motif: "mound" },
  { keywords: ["cocktail", "martini"], palette: "cool", icon: "Martini", hot: false, motif: "mound" },
  { keywords: ["milk"], palette: "cool", icon: "Milk", hot: false, motif: "mound" },
  {
    keywords: [
      "juice",
      "soda",
      "shake",
      "smoothie",
      "lassi",
      "mojito",
      "mocktail",
      "lemonade",
      "beverage",
      "drink",
      "cooler",
      "buttermilk",
      "chaas",
    ],
    palette: "cool",
    icon: "CupSoda",
    hot: false,
    motif: "mound",
  },
  { keywords: ["pizza"], palette: "tomatoBasil", icon: "Pizza", hot: true, motif: "mound" },
  {
    keywords: ["pasta", "spaghetti", "penne", "alfredo", "lasagna", "italian"],
    palette: "tomatoBasil",
    icon: "UtensilsCrossed",
    hot: true,
    motif: "mound",
  },
  {
    keywords: ["burger", "sandwich", "wrap", "kathi roll", "spring roll", "frankie"],
    palette: "wheat",
    icon: "Sandwich",
    hot: true,
    motif: "mound",
  },
  { keywords: ["salad", "raita", "kosambari"], palette: "leaf", icon: "Salad", hot: false, motif: "mound" },
  { keywords: ["prawn", "shrimp"], palette: "ocean", icon: "Shrimp", hot: true, motif: "mound" },
  {
    keywords: ["crab", "shellfish", "oyster", "clam"],
    palette: "ocean",
    icon: "Shell",
    hot: true,
    motif: "mound",
  },
  {
    keywords: ["seafood", "fish", "squid", "anchovy", "salmon", "tuna", "pomfret", "surmai", "meen"],
    palette: "ocean",
    icon: "Fish",
    hot: true,
    motif: "mound",
  },
  {
    keywords: [
      "noodle",
      "hakka",
      "chowmein",
      "chow mein",
      "ramen",
      "manchurian",
      "schezwan",
      "szechuan",
      "dim sum",
      "momo",
      "chinese",
      "fried rice",
    ],
    palette: "redTeal",
    icon: "Soup",
    hot: true,
    motif: "bowl",
  },
  {
    keywords: ["biryani", "pulao", "pulav", "khichdi", "dum"],
    palette: "saffron",
    icon: "CookingPot",
    hot: true,
    motif: "bowl",
  },
  {
    keywords: ["dosa", "dosai", "uttapam", "uthappam", "pesarattu", "adai"],
    palette: "amberCream",
    icon: "UtensilsCrossed",
    hot: true,
    motif: "fold",
  },
  {
    keywords: ["idli", "vada", "pongal", "upma", "south indian", "tiffin", "sambar", "rasam"],
    palette: "amberCream",
    icon: "Soup",
    hot: true,
    motif: "discs",
  },
  {
    keywords: ["kebab", "tikka", "tandoori", "tandoor", "grill", "barbecue", "bbq", "seekh", "angara"],
    palette: "grill",
    icon: "Flame",
    hot: true,
    motif: "mound",
  },
  {
    keywords: ["chicken", "drumstick", "wings"],
    palette: "grill",
    icon: "Drumstick",
    hot: true,
    motif: "mound",
  },
  {
    keywords: ["mutton", "lamb", "beef", "keema", "gosht", "steak", "sizzler"],
    palette: "grill",
    icon: "Beef",
    hot: true,
    motif: "mound",
  },
  { keywords: ["bacon"], palette: "grill", icon: "Bacon", hot: true, motif: "mound" },
  { keywords: ["ham", "pork", "sausage"], palette: "grill", icon: "Ham", hot: true, motif: "mound" },
  {
    keywords: ["egg", "omelette", "omelet", "bhurji"],
    palette: "amberCream",
    icon: "EggFried",
    hot: true,
    motif: "discs",
  },
  { keywords: ["paneer", "cheese"], palette: "spiced", icon: "Cheese", hot: true, motif: "mound" },
  { keywords: ["soup", "shorba", "broth"], palette: "spiced", icon: "Soup", hot: true, motif: "bowl" },
  {
    keywords: [
      "curry",
      "masala",
      "korma",
      "dal",
      "sabzi",
      "north indian",
      "gravy",
      "makhani",
      "handi",
      "kadai",
      "chettinad",
      "andhra",
      "hyderabadi",
    ],
    palette: "spiced",
    icon: "CookingPot",
    hot: true,
    motif: "bowl",
  },
  {
    keywords: ["croissant", "bun", "bakery", "bread roll"],
    palette: "wheat",
    icon: "Croissant",
    hot: true,
    motif: "mound",
  },
  {
    keywords: [
      "naan",
      "roti",
      "paratha",
      "parotta",
      "poori",
      "puri",
      "bhature",
      "kulcha",
      "chapati",
      "phulka",
      "bread",
      "breads",
    ],
    palette: "wheat",
    icon: "Wheat",
    hot: true,
    motif: "discs",
  },
  {
    keywords: ["samosa", "pakora", "bhaji", "starter", "snack", "appetizer", "chaat", "fry", "fries"],
    palette: "amberCream",
    icon: "Flame",
    hot: true,
    motif: "mound",
  },
  { keywords: ["breakfast"], palette: "amberCream", icon: "EggFried", hot: true, motif: "discs" },
  {
    keywords: ["main course", "mains", "thali", "meal", "combo"],
    palette: "spiced",
    icon: "UtensilsCrossed",
    hot: true,
    motif: "mound",
  },
  { keywords: ["continental"], palette: "leaf", icon: "ChefHat", hot: true, motif: "mound" },
  { keywords: ["apple"], palette: "berry", icon: "Apple", hot: false, motif: "mound" },
  { keywords: ["grape"], palette: "berry", icon: "Grape", hot: false, motif: "mound" },
  {
    keywords: ["cherry", "berry", "strawberry"],
    palette: "berry",
    icon: "Cherry",
    hot: false,
    motif: "mound",
  },
  {
    keywords: ["citrus", "orange", "lemon", "lime", "mango", "fruit"],
    palette: "amberCream",
    icon: "Citrus",
    hot: false,
    motif: "mound",
  },
  { keywords: ["carrot"], palette: "leaf", icon: "Carrot", hot: true, motif: "mound" },
  {
    keywords: ["nut", "almond", "cashew", "peanut", "pista"],
    palette: "wheat",
    icon: "Nut",
    hot: false,
    motif: "mound",
  },
  { keywords: ["vegan", "jain"], palette: "leaf", icon: "Vegan", hot: true, motif: "mound" },
  {
    keywords: ["veg", "vegetarian", "leafy", "greens"],
    palette: "leaf",
    icon: "Leaf",
    hot: true,
    motif: "mound",
  },
];

const ICONS: Record<string, typeof Soup> = {
  Apple,
  Bacon,
  Beef,
  Beer,
  CakeSlice,
  Candy,
  Carrot,
  Cheese,
  ChefHat,
  Cherry,
  Citrus,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Dessert,
  Donut,
  Drumstick,
  EggFried,
  Fish,
  Flame,
  Grape,
  Ham,
  IceCreamCone,
  Leaf,
  Martini,
  Milk,
  Nut,
  Pizza,
  Popcorn,
  Salad,
  Sandwich,
  Shell,
  Shrimp,
  Soup,
  UtensilsCrossed,
  Vegan,
  Wheat,
  Wine,
};

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function keywordIndex(haystack: string, keyword: string): number {
  // Short keywords ("tea", "egg", "dal") must match a whole word so
  // "steak" never becomes tea and "veggie" never becomes egg.
  if (keyword.length <= 3) {
    const match = new RegExp(`(^| )${keyword}( |$)`).exec(haystack);
    return match ? match.index : -1;
  }
  return haystack.indexOf(keyword);
}

function ruleForName(name: string): Rule | null {
  const haystack = normalize(name);
  for (const rule of RULES) {
    if (rule.keywords.some((k) => keywordIndex(haystack, k) >= 0)) return rule;
  }
  return null;
}

function ruleForContext(context: string): Rule | null {
  // Cuisine/category lists are ordered by importance, so the earliest
  // mention wins rather than rule order: ["South Indian", "Biryani"]
  // reads amber-cream, ["Biryani", "North Indian"] reads saffron.
  const haystack = normalize(context);
  let best: Rule | null = null;
  let bestIndex = Number.POSITIVE_INFINITY;
  for (const rule of RULES) {
    for (const keyword of rule.keywords) {
      const index = keywordIndex(haystack, keyword);
      if (index >= 0 && index < bestIndex) {
        best = rule;
        bestIndex = index;
      }
    }
  }
  return best;
}

/** FNV-1a: small, stable across renders and sessions. */
function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Pure, DOM-free spec for a dish/restaurant illustration. Deterministic:
 * the same name + cuisines (+ optional dish_id/restaurant_id seed)
 * always yields the same palette, icon, hue shift and rotation, so a
 * grid looks varied but intentional and never flickers between renders.
 */
export function foodArtFor(
  name: string,
  cuisinesOrCategory?: string | string[] | null,
  seed?: string,
): FoodArtSpec {
  const context = Array.isArray(cuisinesOrCategory)
    ? cuisinesOrCategory.join(" ")
    : (cuisinesOrCategory ?? "");
  const rule = ruleForName(name) ?? ruleForContext(context);
  const hash = hashOf(`${seed ?? ""}|${normalize(name)}|${normalize(context)}`);
  return {
    palette: rule?.palette ?? "leaf",
    icon: rule?.icon ?? "UtensilsCrossed",
    hueShift: (hash % 17) - 8,
    rotation: ((hash >>> 5) % 13) - 6,
    // "Cold coffee" / "iced tea" must not steam, whatever the rule says.
    hot: /\b(cold|iced|chilled)\b/.test(normalize(name)) ? false : (rule?.hot ?? true),
    motif: rule?.motif ?? "mound",
  };
}

/** Deterministic garnish speckles inside the food, from the same hash. */
function speckles(seedText: string, count: number, radius: number, cx: number, cy: number) {
  let state = hashOf(seedText) || 1;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 0xffffffff;
  };
  return Array.from({ length: count }, (_, i) => {
    const angle = next() * Math.PI * 2;
    const dist = Math.sqrt(next()) * radius;
    return {
      key: `sp-${i}-${Math.round(dist * 10)}`,
      x: cx + Math.cos(angle) * dist,
      y: cy + Math.sin(angle) * dist * 0.92,
      r: 1.1 + next() * 1.9,
      herb: next() > 0.55,
      tilt: Math.round(next() * 160 - 80),
    };
  });
}

export type FoodArtVariant = "card" | "row" | "thumb";

export interface FoodArtProps {
  name: string;
  category?: string | string[] | null;
  cuisines?: string[];
  imageUrl?: string | null;
  /** dish_id / restaurant_id, for stable per-item variation. */
  seed?: string;
  variant?: FoodArtVariant;
  className?: string;
}

const ICON_SIZE: Record<FoodArtVariant, number> = { card: 46, row: 36, thumb: 22 };

export function FoodArt({
  name,
  category,
  cuisines,
  imageUrl,
  seed,
  variant = "row",
  className,
}: FoodArtProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const context = cuisines ?? category;
  const spec = foodArtFor(name, context, seed);
  const palette = PALETTES[spec.palette];
  const Icon = ICONS[spec.icon] ?? UtensilsCrossed;
  const garnish = speckles(
    `${seed ?? name}|${spec.palette}`,
    variant === "thumb" ? 7 : 13,
    spec.motif === "bowl" ? 15 : 20,
    60,
    spec.motif === "bowl" ? 57 : 66,
  );
  const ringDots = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2 + (spec.rotation * Math.PI) / 180;
    return { key: `dot-${i}`, x: 60 + Math.cos(angle) * 52, y: 64 + Math.sin(angle) * 52 };
  });
  const scallops = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 9) * Math.PI * 2 + spec.rotation / 40;
    return { key: `sc-${i}`, x: 60 + Math.cos(angle) * 23.5, y: 66 + Math.sin(angle) * 22 };
  });

  if (imageUrl && failedUrl !== imageUrl) {
    return (
      <span className={`food-art food-art-${variant} food-art-photo ${className ?? ""}`} aria-hidden="true">
        <img
          className="food-art-img"
          src={imageUrl}
          alt=""
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
        />
      </span>
    );
  }

  return (
    <span
      className={`food-art food-art-${variant} ${className ?? ""}`}
      aria-hidden="true"
      data-palette={spec.palette}
    >
      <svg
        className="food-art-svg"
        viewBox="0 0 120 120"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
        aria-hidden="true"
        style={{ filter: `hue-rotate(${spec.hueShift}deg)` }}
      >
        <defs>
          <linearGradient id={`fa-bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={palette.bg[0]} />
            <stop offset="100%" stopColor={palette.bg[1]} />
          </linearGradient>
          <radialGradient id={`fa-glow-${uid}`} cx="0.28" cy="0.16" r="0.85">
            <stop offset="0%" stopColor={palette.glow} stopOpacity="0.5" />
            <stop offset="55%" stopColor={palette.glow} stopOpacity="0.12" />
            <stop offset="100%" stopColor={palette.glow} stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`fa-plate-${uid}`} cx="0.38" cy="0.32" r="0.9">
            <stop offset="0%" stopColor={palette.plate[0]} />
            <stop offset="72%" stopColor={palette.plate[0]} />
            <stop offset="100%" stopColor={palette.plate[1]} />
          </radialGradient>
          <radialGradient id={`fa-food-${uid}`} cx="0.36" cy="0.3" r="0.95">
            <stop offset="0%" stopColor={palette.food[0]} />
            <stop offset="100%" stopColor={palette.food[1]} />
          </radialGradient>
        </defs>

        <rect width="120" height="120" fill={`url(#fa-bg-${uid})`} />
        <rect width="120" height="120" fill={`url(#fa-glow-${uid})`} />
        {/* corner arcs + dot ring: quiet pattern, rotated per item */}
        <g fill="none" stroke={palette.pattern} strokeOpacity="0.35">
          <circle cx="118" cy="-4" r="26" strokeWidth="1.6" strokeDasharray="3 5" />
          <circle cx="118" cy="-4" r="38" strokeWidth="1.4" strokeDasharray="3 6" />
          <circle cx="2" cy="122" r="30" strokeWidth="1.4" strokeDasharray="3 6" />
        </g>
        {ringDots.map((d) => (
          <circle key={d.key} cx={d.x} cy={d.y} r="1.7" fill={palette.pattern} fillOpacity="0.55" />
        ))}

        {spec.hot && (
          <g
            className="food-art-steam"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.85"
            strokeWidth="3"
            strokeLinecap="round"
          >
            <path d="M46 26 q4 -6 0 -12 q-4 -5 0 -10" />
            <path d="M60 24 q4 -6 0 -12 q-4 -5 0 -10" />
            <path d="M74 26 q4 -6 0 -12 q-4 -5 0 -10" />
          </g>
        )}

        {/* plate shadow, rim, concentric rings, well, inner shadow */}
        <ellipse cx="60" cy="108" rx="40" ry="7" fill="#000000" fillOpacity="0.28" />
        <circle
          cx="60"
          cy="64"
          r="43"
          fill={`url(#fa-plate-${uid})`}
          stroke={palette.plateEdge}
          strokeWidth="1.6"
        />
        <circle
          cx="60"
          cy="64"
          r="38.5"
          fill="none"
          stroke={palette.accent}
          strokeOpacity="0.5"
          strokeWidth="1.6"
        />
        <circle
          cx="60"
          cy="64"
          r="34"
          fill={palette.well}
          stroke={palette.plateEdge}
          strokeOpacity="0.55"
          strokeWidth="1"
        />
        <circle cx="60" cy="64" r="32.5" fill="none" stroke="#3A2A14" strokeOpacity="0.14" strokeWidth="5" />
        <path
          d="M30 42 A38 38 0 0 1 58 27"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.9"
          strokeWidth="3.4"
          strokeLinecap="round"
        />

        {spec.motif === "bowl" && (
          <g>
            <ellipse cx="60" cy="58" rx="29" ry="10" fill={`url(#fa-food-${uid})`} />
            <path d="M31 58 A29 26 0 0 0 89 58 Z" fill={palette.food[1]} fillOpacity="0.92" />
            <path
              d="M31 58 A29 26 0 0 0 89 58"
              fill="none"
              stroke={palette.accent}
              strokeOpacity="0.65"
              strokeWidth="2"
            />
            <ellipse cx="60" cy="57" rx="25" ry="7.5" fill={palette.food[0]} fillOpacity="0.85" />
          </g>
        )}
        {spec.motif === "fold" && (
          <g transform={`rotate(${spec.rotation - 7} 60 66)`}>
            <path
              d="M60 34 L88 88 Q60 98 32 88 Z"
              fill={`url(#fa-food-${uid})`}
              stroke={palette.food[1]}
              strokeOpacity="0.5"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <path
              d="M60 40 L80 84"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.45"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M48 62 Q60 56 72 62"
              fill="none"
              stroke={palette.food[1]}
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )}
        {spec.motif === "discs" && (
          <g>
            <circle cx="46" cy="76" r="16" fill={`url(#fa-food-${uid})`} fillOpacity="0.88" />
            <circle cx="74" cy="76" r="16" fill={`url(#fa-food-${uid})`} fillOpacity="0.94" />
            <circle cx="60" cy="56" r="17" fill={`url(#fa-food-${uid})`} />
            <circle
              cx="60"
              cy="56"
              r="17"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.35"
              strokeWidth="2"
            />
          </g>
        )}
        {spec.motif === "mound" && (
          <g>
            {scallops.map((s) => (
              <circle key={s.key} cx={s.x} cy={s.y} r="9.5" fill={palette.food[0]} fillOpacity="0.55" />
            ))}
            <circle cx="60" cy="66" r="27" fill={`url(#fa-food-${uid})`} />
            <ellipse
              cx="49"
              cy="53"
              rx="13"
              ry="8"
              fill="#FFFFFF"
              fillOpacity="0.28"
              transform="rotate(-24 49 53)"
            />
          </g>
        )}

        {garnish.map((g) =>
          g.herb ? (
            <ellipse
              key={g.key}
              cx={g.x}
              cy={g.y}
              rx={g.r * 1.7}
              ry={g.r * 0.7}
              fill={palette.herb}
              fillOpacity="0.8"
              transform={`rotate(${g.tilt} ${g.x} ${g.y})`}
            />
          ) : (
            <circle key={g.key} cx={g.x} cy={g.y} r={g.r} fill={palette.garnish} fillOpacity="0.9" />
          ),
        )}
        <circle cx="84" cy="44" r="3" fill={palette.accent} />
        <circle cx="37" cy="88" r="2.4" fill={palette.accent} fillOpacity="0.85" />
      </svg>
      <span className="food-art-icon" style={{ color: palette.icon }}>
        <Icon size={ICON_SIZE[variant]} strokeWidth={1.7} aria-hidden="true" />
      </span>
    </span>
  );
}
