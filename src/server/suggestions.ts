/**
 * Time-of-day + weather suggestions (Phase 5).
 *
 * Suggestions are ranked by time bucket (and weather, when known),
 * but filtering is pure guardrails: open restaurant, user's city,
 * diet/allergen-safe, within budget. Time and weather only change the
 * ORDER of safe dishes — they can never surface a blocked one.
 *
 * Weather comes from Open-Meteo (free, no API key) for known cities.
 * Any failure — unknown city, network, timeout, bad payload — returns
 * null and the UI honestly shows time-only suggestions. Weather is
 * never invented.
 */

export type TimeBucket = "breakfast" | "lunch" | "snacks" | "dinner";

export function timeBucket(hour: number): TimeBucket {
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "snacks";
  return "dinner";
}

/** Current hour in India, whatever timezone the server runs in. */
export function hourInIndia(now = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  return Number(parts.find((p) => p.type === "hour")?.value ?? 12);
}

/** Dish-name/category keywords that suit each time bucket. */
export const BUCKET_KEYWORDS: Record<TimeBucket, string[]> = {
  breakfast: ["dosa", "idli", "pongal", "paratha", "omelette", "upma", "poha", "south indian"],
  lunch: ["thali", "biryani", "rice", "dal", "curry", "north indian", "meals"],
  snacks: ["chaat", "samosa", "pakora", "chikki", "kulfi", "sundae", "starters", "desserts", "bread"],
  dinner: ["biryani", "curry", "pizza", "pasta", "noodles", "roti", "naan", "north indian", "chinese"],
};

export interface Weather {
  temperatureC: number;
  condition: "rainy" | "hot" | "cold" | "mild";
  label: string;
}

/** Keywords that suit a weather condition (ranking only, never filtering). */
export const WEATHER_KEYWORDS: Record<Weather["condition"], string[]> = {
  rainy: ["soup", "pakora", "samosa", "chai", "noodles", "curry"],
  hot: ["kulfi", "sundae", "salad", "lassi", "juice", "desserts"],
  cold: ["soup", "curry", "thali", "biryani", "paratha"],
  mild: [],
};

/** Open-Meteo weather codes: 51-67 drizzle/rain, 80-82 showers, 95+ storm. */
export function weatherFromCode(temperatureC: number, code: number): Weather {
  const rainy = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  const condition: Weather["condition"] = rainy
    ? "rainy"
    : temperatureC >= 34
      ? "hot"
      : temperatureC <= 18
        ? "cold"
        : "mild";
  const label = rainy
    ? `rainy, ${Math.round(temperatureC)}°C`
    : `${condition === "mild" ? "pleasant" : condition}, ${Math.round(temperatureC)}°C`;
  return { temperatureC, condition, label };
}

/** Approximate coordinates for the cities in the catalog. */
const CITY_COORDS: Record<string, { lat: number; lon: number }> = {
  chennai: { lat: 13.08, lon: 80.27 },
  bengaluru: { lat: 12.97, lon: 77.59 },
  bangalore: { lat: 12.97, lon: 77.59 },
  mumbai: { lat: 19.08, lon: 72.88 },
  delhi: { lat: 28.61, lon: 77.21 },
  hyderabad: { lat: 17.39, lon: 78.49 },
  pune: { lat: 18.52, lon: 73.86 },
};

const weatherCache = new Map<string, { at: number; weather: Weather | null }>();
const WEATHER_CACHE_MS = 30 * 60 * 1000;

type FetchFn = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/**
 * Current weather for a city from Open-Meteo, or null when unknown /
 * unreachable. Cached 30 minutes so a demo does not hammer the API.
 */
export async function fetchWeather(
  city: string,
  fetchFn: FetchFn = (url, init) => fetch(url, init),
): Promise<Weather | null> {
  const coords = CITY_COORDS[city.trim().toLowerCase()];
  if (!coords) return null;
  const cached = weatherCache.get(city.toLowerCase());
  if (cached && Date.now() - cached.at < WEATHER_CACHE_MS) return cached.weather;
  let weather: Weather | null = null;
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
      `&current=temperature_2m,weather_code`;
    const res = await fetchFn(url, { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const body = (await res.json()) as {
        current?: { temperature_2m?: unknown; weather_code?: unknown };
      };
      const temp = body.current?.temperature_2m;
      const code = body.current?.weather_code;
      if (typeof temp === "number" && typeof code === "number") {
        weather = weatherFromCode(temp, code);
      }
    }
  } catch {
    weather = null; // Offline/timeout: time-only suggestions, said plainly.
  }
  weatherCache.set(city.toLowerCase(), { at: Date.now(), weather });
  return weather;
}
