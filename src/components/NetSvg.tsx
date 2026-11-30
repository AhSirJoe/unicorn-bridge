import { useState } from "react";
import type { Company } from "../data/types";
import { initials, TIE_RULE, type PersonCardData } from "../lib/compute";

export interface PeerNode {
  key: string;
  name: string;
  title: string;
  personId?: string; // set when the classmate is a listed person (opens the drawer)
}
export interface NetGroup {
  c: Company;
  cards: PersonCardData[];
  peers: PeerNode[];
  roles: number; // live roles in the student's functions
}

const RING = { Strong: 0.5, Warm: 0.66, Light: 0.8 } as const;
const HUES = [212, 168, 262, 24, 330, 190, 140, 45];
const hueOf = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
};

/**
 * Radial network: you in the center; CBS people placed on rings by tie strength (strong closest);
 * the companies they open on the outer ring. Hover a company or person to light up the path.
 * Company size shows live roles in your functions (a fact, not a score).
 */
export function NetSvg({
  groups,
  savedIds,
  selected,
  onCompany,
  onPerson,
  compact = false,
}: {
  groups: NetGroup[];
  savedIds: Set<string>;
  selected?: string | null;
  onCompany?: (id: string) => void;
  onPerson: (id: string) => void;
  compact?: boolean;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const focus = hover ?? selected ?? null;
  const N = Math.max(groups.length, 1);
  const W = 1000,
    H = compact ? 780 : 920;
  const cx = W / 2,
    cy = H / 2;
  const R = compact ? 300 : 360;
  const rCo = R;
  const slice = (2 * Math.PI) / N;
  const key = (e: React.KeyboardEvent, fn: () => void) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };

  const activeOf = (id: string | null) => (id ? groups.find((g) => g.c.id === id || g.cards.some((p) => p.person.id === id))?.c.id ?? null : null);
  const active = activeOf(focus);

  const layout = groups.map((g, i) => {
    const a = -Math.PI / 2 + slice * i;
    const nodes = [
      ...g.cards.map((p) => ({ kind: "person" as const, p, label: p.tie.label as keyof typeof RING | "None" })),
      ...g.peers.map((p) => ({ kind: "peer" as const, peer: p, label: "Warm" as const })),
    ];
    const spread = Math.min(slice * 0.86, 0.75);
    const placed = nodes.map((n, j) => {
      const t = nodes.length === 1 ? 0 : j / (nodes.length - 1) - 0.5;
      const ang = a + t * spread;
      const ring = n.kind === "peer" ? 0.74 : RING[n.label === "None" ? "Light" : n.label];
      const r = R * ring + (nodes.length > 2 ? (j % 2 ? 16 : -10) : 0);
      return { ...n, x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
    });
    return { g, a, sx: cx + rCo * Math.cos(a), sy: cy + rCo * Math.sin(a), placed };
  });

  return (
    <svg className={`net${compact ? " compact" : ""}`} viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Network map of your CBS paths into NYC startups">
      <defs>
        <radialGradient id="netglow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c084fc" stopOpacity="0.30" />
          <stop offset="60%" stopColor="#f472b6" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#f472b6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="yougrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="55%" stopColor="#ec4899" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
        <radialGradient id="halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f472b6" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#a78bfa" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#a78bfa" stopOpacity="0" />
        </radialGradient>
        <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <circle cx={cx} cy={cy} r={R * 0.55} fill="url(#netglow)" />
      {(["Strong", "Warm", "Light"] as const).map((l) => (
        <g key={l}>
          <circle className="ring" cx={cx} cy={cy} r={R * RING[l]} />
          {!compact && (
            <text className="ringlbl" x={cx} y={cy - R * RING[l] - 6} textAnchor="middle">
              {l}
            </text>
          )}
        </g>
      ))}

      {/* Edges first, so nodes sit on top */}
      {layout.map(({ g, sx, sy, placed }, gi) => {
        const dim = active && active !== g.c.id ? " dim" : "";
        const lit = active === g.c.id ? " lit flow" : "";
        return (
          <g key={g.c.id} style={{ animationDelay: `${gi * 40}ms` }} className="edges">
            {placed.map((n) => {
              const cls = n.kind === "peer" ? "peer" : n.label.toLowerCase();
              const id = n.kind === "peer" ? n.peer.key : n.p.person.id;
              return (
                <g key={id}>
                  <path className={`e ${cls}${dim}${lit}`} d={`M${cx},${cy} Q${(cx + n.x) / 2 + (n.y - cy) * 0.08},${(cy + n.y) / 2 - (n.x - cx) * 0.08} ${n.x},${n.y}`} />
                  <line className={`ps${dim}${lit}`} x1={n.x} y1={n.y} x2={sx} y2={sy} />
                </g>
              );
            })}
          </g>
        );
      })}

      {layout.map(({ g, a, sx, sy, placed }) => {
        const co = Math.cos(a),
          si = Math.sin(a);
        const dim = active && active !== g.c.id ? " dim" : "";
        const isActive = active === g.c.id;
        const anchor = co > 0.25 ? "start" : co < -0.25 ? "end" : "middle";
        const size = 18 + Math.min(14, g.roles * 1.2);
        const lx = sx + (size + 10) * co,
          ly = sy + (size + 10) * si + (anchor === "middle" ? (si < 0 ? -10 : 16) : 4);
        const hue = hueOf(g.c.name);
        const paths = placed.length;
        return (
          <g key={g.c.id}>
            {placed.map((n) =>
              n.kind === "peer" ? (
                <g
                  key={n.peer.key}
                  className={`n p peer${dim}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.peer.name}, classmate, ${n.peer.title}`}
                  onClick={() => n.peer.personId && onPerson(n.peer.personId)}
                  onKeyDown={(e) => key(e, () => n.peer.personId && onPerson(n.peer.personId))}
                  onMouseEnter={() => setHover(g.c.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${n.peer.name}, classmate. ${n.peer.title}.`}</title>
                  <rect x={n.x - 11} y={n.y - 11} width={22} height={22} rx={4} transform={`rotate(45 ${n.x} ${n.y})`} />
                  <text x={n.x} y={n.y + 3.6}>
                    {initials(n.peer.name)}
                  </text>
                </g>
              ) : (
                <g
                  key={n.p.person.id}
                  className={`n p ${n.label.toLowerCase()}${dim}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.p.person.name} at ${g.c.name}, ${n.label} tie`}
                  onClick={() => onPerson(n.p.person.id)}
                  onKeyDown={(e) => key(e, () => onPerson(n.p.person.id))}
                  onMouseEnter={() => setHover(n.p.person.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${n.p.person.name}, ${n.p.person.currentTitle || n.p.position.title}. ${n.p.tie.reasons[0]?.text ?? ""}`}</title>
                  <circle cx={n.x} cy={n.y} r={compact ? 14 : 13} />
                  <text x={n.x} y={n.y + 3.8}>
                    {initials(n.p.person.name)}
                  </text>
                  {!compact && hover === n.p.person.id && (
                    <g className="tip">
                      <rect x={n.x - 110} y={n.y - 52} width={220} height={34} rx={8} />
                      <text x={n.x} y={n.y - 31} textAnchor="middle">
                        {n.p.person.name.length > 26 ? n.p.person.name.slice(0, 25) + "…" : n.p.person.name}
                      </text>
                    </g>
                  )}
                </g>
              )
            )}
            <g
              className={`n s${savedIds.has(g.c.id) ? " saved" : ""}${isActive ? " active" : ""}${dim}`}
              tabIndex={0}
              role="button"
              aria-label={`${g.c.name}, ${paths} ${paths === 1 ? "path" : "paths"}, ${g.roles} roles in your functions`}
              onClick={() => onCompany?.(g.c.id)}
              onKeyDown={(e) => key(e, () => onCompany?.(g.c.id))}
              onMouseEnter={() => setHover(g.c.id)}
              onMouseLeave={() => setHover(null)}
            >
              {isActive && (
                <>
                  <circle className="halo" cx={sx} cy={sy} r={size + 38} fill="url(#halo)" />
                  <circle className="haloring" cx={sx} cy={sy} r={size + 8} />
                </>
              )}
              <circle cx={sx} cy={sy} r={size} style={{ fill: `hsl(${hue} 90% ${isActive ? 62 : 55}%)`, stroke: `hsl(${hue} 95% 82%)` }} />
              <text className="ini" x={sx} y={sy + 4} style={{ fill: `hsl(${hue} 60% 14%)` }}>
                {g.c.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase()}
              </text>
              <text className={`lbl${isActive ? " on" : ""}`} textAnchor={anchor} x={lx} y={ly}>
                {g.c.name}
              </text>
              {!compact && (
                <text className="sub" textAnchor={anchor} x={lx} y={ly + 15}>
                  {paths} {paths === 1 ? "path" : "paths"}
                  {g.roles ? ` · ${g.roles} ${g.roles === 1 ? "role" : "roles"} for you` : ""}
                </text>
              )}
            </g>
          </g>
        );
      })}
      <g className="you">
        <circle className="pulse" cx={cx} cy={cy} r={40} />
        <circle cx={cx} cy={cy} r={38} fill="url(#yougrad)" />
        <text x={cx} y={cy + 6}>
          You
        </text>
      </g>
    </svg>
  );
}

/** The same tie definition used on company pages and in the drawer. */
export function TieLegend({ showNodes = true }: { showNodes?: boolean }) {
  const cls = ["l3", "l2", "l1"];
  return (
    <div className="legend">
      {TIE_RULE.levels.map((l, i) => (
        <div key={l.label}>
          <i className={cls[i]} />
          <span>
            <b>{l.label}</b> ({l.points}): {l.example}
          </span>
        </div>
      ))}
      {showNodes && (
        <>
          <div>
            <i className="cp" />
            Classmate who worked there
          </div>
          <div>
            <i className="cs" />
            Company in your pipeline (bigger = more roles for you)
          </div>
        </>
      )}
    </div>
  );
}
