import { useEffect, useRef, type ReactNode } from "react";
import type { Tie } from "../lib/compute";
import { fmtDate, initials } from "../lib/compute";
import type { VisaStated } from "../data/types";
import { Icon } from "./icons";

/** Unicorn Bridge mark: a unicorn horn rising from a bridge, in CBS blue. */
export function BridgeMark({ size = 28 }: { size?: number; dark?: boolean }) {
  // The unicorn-on-the-bridge app icon (public/icon-*.png); corners are already transparent.
  return <img src={size > 64 ? "/icon-512.png" : "/icon-192.png"} width={size} height={size} alt="" aria-hidden="true" style={{ display: "block", borderRadius: "22%" }} />;
}

/* ---------- Small pieces ---------- */

export function TiePill({ tie, suffix = "" }: { tie: Pick<Tie, "label" | "strength">; suffix?: string }) {
  if (tie.label === "None") return null;
  return (
    <span className={`pill ${tie.label.toLowerCase()}`}>
      <span className={`dot ${tie.label.toLowerCase()}`} />
      {tie.label} tie{suffix}
    </span>
  );
}

/** Shown only when a posting states its visa policy; most postings don't, so "Not stated" is left unsaid. */
export function VisaLabel({ v, prefix = "Visa" }: { v: VisaStated; prefix?: string }) {
  if (v !== "Yes" && v !== "No") return null;
  const cls = v === "Yes" ? "yes" : "no";
  const txt = v === "Yes" ? "Stated yes" : "Stated no";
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

export function ExtLink({ href, children, className, title, onClick }: { href: string; children: ReactNode; className?: string; title?: string; onClick?: () => void }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className} title={title} onClick={onClick}>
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
