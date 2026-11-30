import { useEffect, useRef, type ReactNode } from "react";
import type { Tie } from "../lib/compute";
import { fmtDate, initials } from "../lib/compute";
import type { VisaStated } from "../data/types";

/* ---------- Icons (inline, stroke-based) ---------- */
const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const Icon = {
  heart: (on = false) => (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...P} fill={on ? "currentColor" : "none"}>
      <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
    </svg>
  ),
  flag: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...P}>
      <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
    </svg>
  ),
  copy: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...P}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  ),
  ext: () => (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" {...P}>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  ),
  check: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...P}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  shield: () => (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...P}>
      <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  x: () => (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" {...P}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  building: () => (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...P}>
      <rect x="5" y="3" width="14" height="18" rx="1.5" />
      <path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M11 21v-3h2v3" />
    </svg>
  ),
  map: () => (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...P}>
      <circle cx="12" cy="12" r="2.5" />
      <circle cx="5" cy="6" r="2" />
      <circle cx="19" cy="6" r="2" />
      <circle cx="18" cy="19" r="2" />
      <path d="M10.2 10.4L6.5 7.4M13.8 10.4l3.7-3M13.6 13.8l3 3.6" />
    </svg>
  ),
  pipeline: () => (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...P}>
      <rect x="3" y="4" width="5" height="16" rx="1.2" />
      <rect x="10" y="4" width="5" height="11" rx="1.2" />
      <rect x="17" y="4" width="4" height="7" rx="1.2" />
    </svg>
  ),
  door: () => (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...P}>
      <path d="M5 21V4a1 1 0 0 1 1-1h9l4 2v16" />
      <path d="M3 21h18M12 12.5v.5" />
    </svg>
  ),
  chart: () => (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" {...P}>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  people: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...P}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.6M17.5 14.2A5.5 5.5 0 0 1 20.5 19" />
    </svg>
  ),
  linkedin: () => (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="currentColor">
      <path d="M4.98 3.5A2.5 2.5 0 1 1 5 8.5a2.5 2.5 0 0 1-.02-5zM3 9.75h4V21H3zM9.5 9.75h3.8v1.6h.06c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.77 2.65 4.77 6.1V21h-4v-4.9c0-1.17-.02-2.68-1.63-2.68-1.64 0-1.89 1.28-1.89 2.6V21h-4z" />
    </svg>
  ),
  send: () => (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...P}>
      <path d="M21 3L10 14M21 3l-7 18-4-7-7-4z" />
    </svg>
  ),
};

/** Unicorn Bridge mark: a unicorn horn rising from a bridge, on a violet-to-gold gradient. */
export function BridgeMark({ size = 28 }: { size?: number; dark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="ub-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C3AED" />
          <stop offset=".55" stopColor="#EC4899" />
          <stop offset="1" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="ub-horn" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FDE68A" />
          <stop offset="1" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#ub-bg)" />
      <path d="M32 8 L37.6 31 H26.4 Z" fill="url(#ub-horn)" />
      <path d="M28.2 26 L36.2 23.6 M29.4 20.6 L34.9 19 M30.6 15.3 L33.5 14.4" stroke="#F59E0B" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8 46 C16 32 24 29.5 32 29.5 C40 29.5 48 32 56 46" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M6 46 H58" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M14 46 V38 M20 46 V33 M44 46 V33 M50 46 V38" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".9" />
      <path d="M50 10 l1.4 3.2 3.2 1.4 -3.2 1.4 -1.4 3.2 -1.4 -3.2 -3.2 -1.4 3.2 -1.4z" fill="#fff" />
    </svg>
  );
}

/* ---------- Small pieces ---------- */
export const tieClass = (t: Pick<Tie, "label">) => t.label.toLowerCase();

export function TiePill({ tie, suffix = "" }: { tie: Pick<Tie, "label" | "strength">; suffix?: string }) {
  if (tie.label === "None") return null;
  return (
    <span className={`pill ${tie.label.toLowerCase()}`} title={`Tie strength ${tie.strength} of 4`}>
      <span className={`dot ${tie.label.toLowerCase()}`} />
      {tie.label} tie{suffix}
    </span>
  );
}

export function VisaLabel({ v, prefix = "Visa" }: { v: VisaStated; prefix?: string }) {
  const cls = v === "Yes" ? "yes" : v === "No" ? "no" : "ns";
  const txt = v === "Yes" ? "Stated yes" : v === "No" ? "Stated no" : "Not stated";
  return (
    <span className={`visa ${cls}`}>
      {prefix}: {txt}
    </span>
  );
}

const LOGO_HUES = [212, 168, 262, 24, 330, 190, 140, 45];
/** A monogram tile with a stable color per company, so the directory scans quickly. */
export function CompanyLogo({ name, size }: { name: string; size?: "sm" }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = LOGO_HUES[h % LOGO_HUES.length];
  const letters = name.replace(/[^A-Za-z0-9 ]/g, "").split(" ").filter(Boolean);
  const mono = (letters.length > 1 ? letters[0][0] + letters[1][0] : name.slice(0, 2)).toUpperCase();
  return (
    <span className={`logo${size ? " " + size : ""}`} aria-hidden="true" style={{ background: `hsl(${hue} 60% 22%)`, color: `hsl(${hue} 85% 82%)`, borderColor: `hsl(${hue} 50% 34%)` }}>
      {mono}
    </span>
  );
}

export function Avatar({ name, tone }: { name: string; tone?: string }) {
  return <span className={`avatar${tone ? " " + tone : ""}`} aria-hidden="true">{initials(name)}</span>;
}

export function ExtLink({ href, children, className, title }: { href: string; children: ReactNode; className?: string; title?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className} title={title}>
      {children}
    </a>
  );
}

/** Every collected fact shows where it came from and when it was last checked. */
export function Source({ href, verified, label = "Source" }: { href: string | null; verified?: string | null; label?: string }) {
  return (
    <span className="src">
      {href ? <ExtLink href={href}>{label}</ExtLink> : label}
      {verified ? ` · Last verified ${fmtDate(verified, { month: "short", day: "numeric", year: "numeric" })}` : ""}
    </span>
  );
}

/* ---------- Overlays ---------- */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

export function Dialog({ title, onClose, children, labelledBy = "dlg-title" }: { title: string; onClose: () => void; children: ReactNode; labelledBy?: string }) {
  useEscape(onClose);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
  }, []);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={labelledBy} ref={ref}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
          <h2 id={labelledBy}>{title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            {Icon.x()}
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

export function Drawer({ onClose, header, footer, children }: { onClose: () => void; header: ReactNode; footer?: ReactNode; children: ReactNode }) {
  useEscape(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Person details">
        <header>
          <div style={{ flex: 1, minWidth: 0 }}>{header}</div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            {Icon.x()}
          </button>
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </aside>
    </>
  );
}
