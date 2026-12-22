import { RotateCw, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { GenieArt } from "./Genie";
import { TiffinArt } from "./Tiffin";

/**
 * Creative loading state: Genie rising from the tiffin while its
 * tiers stack, on a turmeric band over cream. Purely presentational —
 * session boot runs exactly as before and this never delays it.
 * Reduced motion shows the final state (full tiffin, one plain line,
 * no loops). If setup fails, the error and a reload button replace
 * the status lines; if it is merely slow (>10 s), a plain line and
 * the same button appear so nobody is trapped on a spinner.
 */
const STATUS_LINES = [
  "Warming up the tiffin…",
  "Checking your diet and allergies…",
  "Finding restaurants near you…",
];

const SEALS = ["diet checked", "allergies checked", "nothing ordered until you say yes"];

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function BootScreen({ notice }: { notice: string | null }) {
  const [reduced] = useState(prefersReducedMotion);
  const [tiers, setTiers] = useState(reduced ? 3 : 1);
  const [line, setLine] = useState(0);
  const [slow, setSlow] = useState(false);

  // Tiers stack 1 -> 2 -> 3 and hold a beat before restacking.
  useEffect(() => {
    if (reduced || notice) return;
    const timer = setInterval(() => setTiers((t) => (t >= 3 ? 1 : t + 1)), 520);
    return () => clearInterval(timer);
  }, [reduced, notice]);

  useEffect(() => {
    if (reduced || notice) return;
    const timer = setInterval(() => setLine((l) => (l + 1) % STATUS_LINES.length), 1700);
    return () => clearInterval(timer);
  }, [reduced, notice]);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(timer);
  }, []);

  const stuck = Boolean(notice) || slow;
  return (
    <main className="boot-screen">
      <div className="boot-band" aria-hidden="true" />
      <div className="boot-card">
        <div className="boot-art" aria-hidden="true">
          <GenieArt />
          <TiffinArt
            count={tiers}
            width={190}
            className="boot-tiffin"
            ariaLabel="Genie rising from a steel tiffin"
          />
        </div>
        <h1 className="boot-title">Twiggy Genie</h1>
        <p className="boot-line">Setting up your tiffin. One moment.</p>
        {stuck ? (
          <div className="boot-stuck" role="alert">
            <p>
              {notice ??
                "This is taking longer than usual. Nothing is ordered. You can wait a little more, or reload."}
            </p>
            <button type="button" className="primary-btn" onClick={() => window.location.reload()}>
              <RotateCw size={20} strokeWidth={1.75} aria-hidden="true" /> Reload
            </button>
          </div>
        ) : (
          <>
            <p className="boot-status" role="status" aria-live="polite">
              {STATUS_LINES[line]}
            </p>
            <div className="seal-row boot-seals" aria-hidden="true">
              {SEALS.map((seal) => (
                <span key={seal} className="seal-label seal-static">
                  <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" /> {seal}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
