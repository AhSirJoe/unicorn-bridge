import { useEffect, useRef, type ReactNode } from "react";
import type { Tie } from "../lib/compute";
import { fmtDate, initials } from "../lib/compute";
import type { VisaStated } from "../data/types";
import { Icon } from "./icons";

/** Unicorn Bridge mark: a unicorn horn rising from a bridge, in CBS blue. */
export function BridgeMark({ size = 28 }: { size?: number; dark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="ub-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0B2A4A" />
          <stop offset="1" stopColor="#1F5FBF" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#ub-bg)" />
      <path d="M32 8 L37.6 31 H26.4 Z" fill="#B9D9EB" />
      <path d="M28.2 26 L36.2 23.6 M29.4 20.6 L34.9 19 M30.6 15.3 L33.5 14.4" stroke="#1F5FBF" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M8 46 C16 32 24 29.5 32 29.5 C40 29.5 48 32 56 46" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M6 46 H58" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M14 46 V38 M20 46 V33 M44 46 V33 M50 46 V38" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".85" />
    </svg>
  );
}

/* ---------- Small pieces ---------- */
export const tieClass = (t: Pick<Tie, "label">) => t.label.toLowerCase();

export function TiePill({ tie, suffix = "" }: { tie: Pick<Tie, "label" | "strength">; suffix?: string }) {
  if (tie.label === "None") return null;
  return (
    <span className={`pill ${tie.label.toLowerCase()}`}>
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
