import { useState } from "react";
import type { Company } from "../data/types";
import { displayTitle, initials, TIE_RULE, type PersonCardData } from "../lib/compute";

export interface PeerNode {
  key: string;
  name: string;
  title: string;
  personId?: string; // set when the classmate is a listed person (opens the drawer)
}
export interface NetGroup {
  c: Company;
  cards: PersonCardData[]; // drawn on the map (the warmest few)
  allCards: PersonCardData[]; // everyone at this strength, for the side panel
  peers: PeerNode[];
  roles: number; // live roles in the student's functions
  cbs: number; // CBS people and speakers at the company: sets the bubble size
  cbsLabel: string; // "3 CBS people · 1 speaker", as on the company page
}

/** Rings by tie strength: the closer a person sits to you, the stronger the tie. Classmates sit on the warm ring. */
const RING = { Strong: 0.47, Warm: 0.63, Light: 0.78 } as const;
const HUES = [212, 168, 262, 24, 330, 190, 140, 45];
const hueOf = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
};

/**
 * Radial network: you at the center, CBS people on rings by tie strength, the companies they open
 * on the outer ring. Selecting a company (or hovering anything) brings its paths forward with a
 * color change and lets everything else recede. Motion is limited to soft transitions.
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
  const N = Math.max(groups.length, 1);
  const W = 1000;
  const H = compact ? 760 : 900;
  const cx = W / 2;
  const cy = H / 2;
  const R = compact ? 300 : 360;
  const nodeR = 13;
  const slice = (2 * Math.PI) / N;
  const key = (e: React.KeyboardEvent, fn: () => void) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fn();
    }
  };

  // The company a hover or selection points at (a hovered person points at their company).
  const companyOf = (id: string | null) => (id ? groups.find((g) => g.c.id === id || g.cards.some((p) => p.person.id === id) || g.peers.some((p) => p.key === id))?.c.id ?? null : null);
  const active = companyOf(hover) ?? selected ?? null;

  const layout = groups.map((g, i) => {
    const a = -Math.PI / 2 + slice * i;
    const nodes = [
      ...g.cards.map((p) => ({ kind: "person" as const, id: p.person.id, p, label: (p.tie.label === "None" ? "Light" : p.tie.label) as keyof typeof RING })),
      ...g.peers.map((p) => ({ kind: "peer" as const, id: p.key, peer: p, label: "Warm" as const })),
    ];
    // Spread a company's people across its slice; alternate radii slightly so neighbors never touch.
    const spread = Math.min(slice * 0.8, 0.7);
    const placed = nodes.map((n, j) => {
      const t = nodes.length === 1 ? 0 : j / (nodes.length - 1) - 0.5;
      const ang = a + t * spread;
      // Within the Warm ring, someone with one thing in common sits a little closer than someone with none.
      const nudge = n.kind === "person" && n.label === "Warm" ? (n.p.tie.sharedGround >= 1 ? -0.04 : 0.03) : 0;
      const r = R * (RING[n.label] + nudge) + (nodes.length > 2 ? (j % 2 ? 12 : -8) : 0);
      return { ...n, x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
    });
    return { g, a, sx: cx + R * Math.cos(a), sy: cy + R * Math.sin(a), placed };
  });

  const curve = (x: number, y: number) => `M${cx},${cy} Q${(cx + x) / 2 + (y - cy) * 0.12},${(cy + y) / 2 - (x - cx) * 0.12} ${x},${y}`;

  return (
    <svg className={`net${compact ? " compact" : ""}${active ? " focused" : ""}`} viewBox={compact ? `70 20 ${W - 140} ${H - 30}` : `0 0 ${W} ${H}`} role="group" aria-label="Network map of your CBS paths into NYC startups">
      <defs>
        <radialGradient id="net-bg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.10" />
          <stop offset="70%" stopColor="var(--accent)" stopOpacity="0.02" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="net-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx={cx} cy={cy} r={R * 0.9} fill="url(#net-bg)" />
      {(["Strong", "Warm", "Light"] as const).map((l) => (
        <g key={l}>
          <circle className="ring" cx={cx} cy={cy} r={R * RING[l]} />
          {!compact && (
            <text className="ringlbl" x={cx} y={cy - R * RING[l] - 7} textAnchor="middle">
              {l}
            </text>
          )}
        </g>
      ))}

      {/* Paths: you → person (colored by tie) and person → company (hairline) */}
      {layout.map(({ g, sx, sy, placed }) => {
        const state = active ? (active === g.c.id ? " on" : " off") : "";
        return (
          <g key={g.c.id} className={`paths${state}`}>
            {placed.map((n) => (
              <g key={n.id}>
                <path className={`e ${n.kind === "peer" ? "peer" : n.label.toLowerCase()}`} d={curve(n.x, n.y)} />
                <line className="ps" x1={n.x} y1={n.y} x2={sx} y2={sy} />
              </g>
            ))}
          </g>
        );
      })}

      {layout.map(({ g, a, sx, sy, placed }) => {
        const co = Math.cos(a);
        const si = Math.sin(a);
        const isActive = active === g.c.id;
        const state = active ? (isActive ? " on" : " off") : "";
        const anchor = co > 0.25 ? "start" : co < -0.25 ? "end" : "middle";
        // Bubble size = how many CBS people work there (capped so one giant doesn't swamp the ring).
        const size = 15 + Math.min(13, g.cbs * 1.6);
        const lx = sx + (size + 9) * co;
        const ly = sy + (size + 9) * si + (anchor === "middle" ? (si < 0 ? -6 : 14) : 4);
        const hue = hueOf(g.c.name);
        return (
          <g key={g.c.id} className={`grp${state}`}>
            {placed.map((n) =>
              n.kind === "peer" ? (
                <g
                  key={n.id}
                  className="n p peer"
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.peer.name}, classmate, ${n.peer.title}`}
                  onClick={() => (n.peer.personId ? onPerson(n.peer.personId) : onCompany?.(g.c.id))}
                  onKeyDown={(e) => key(e, () => (n.peer.personId ? onPerson(n.peer.personId) : onCompany?.(g.c.id)))}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${n.peer.name}, classmate: ${n.peer.title}`}</title>
                  <rect x={n.x - nodeR + 1} y={n.y - nodeR + 1} width={(nodeR - 1) * 2} height={(nodeR - 1) * 2} rx={7} />
                  <text x={n.x} y={n.y + 3.8}>
                    {initials(n.peer.name)}
                  </text>
                </g>
              ) : (
                <g
                  key={n.id}
                  className={`n p ${n.label.toLowerCase()}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.p.person.name} at ${g.c.name}, ${n.label} tie`}
                  onClick={() => onPerson(n.p.person.id)}
                  onKeyDown={(e) => key(e, () => onPerson(n.p.person.id))}
                  onMouseEnter={() => setHover(n.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <title>{`${n.p.person.name}, ${displayTitle(n.p.person, n.p.position)}. ${n.p.tie.reasons[0]?.text ?? ""}`}</title>
                  <circle cx={n.x} cy={n.y} r={nodeR} />
                  <text x={n.x} y={n.y + 3.8}>
                    {initials(n.p.person.name)}
                  </text>
                </g>
              )
            )}
            <g
              className={`n s${savedIds.has(g.c.id) ? " saved" : ""}`}
              tabIndex={0}
              role="button"
              aria-label={`${g.c.name}, ${g.cbsLabel}`}
              onClick={() => onCompany?.(g.c.id)}
              onKeyDown={(e) => key(e, () => onCompany?.(g.c.id))}
              onMouseEnter={() => setHover(g.c.id)}
              onMouseLeave={() => setHover(null)}
            >
              <circle className="halo" cx={sx} cy={sy} r={size + 30} fill="url(#net-halo)" />
              <circle className="body" cx={sx} cy={sy} r={size} style={{ ["--h" as string]: hue }} />
              <text className="ini" x={sx} y={sy + 4}>
                {g.c.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase()}
              </text>
              <text className="lbl" textAnchor={anchor} x={lx} y={ly}>
                {g.c.name}
              </text>
            </g>
          </g>
        );
      })}

      <g className="you">
        <circle className="youhalo" cx={cx} cy={cy} r={58} fill="url(#net-halo)" />
        <circle cx={cx} cy={cy} r={34} />
        <text x={cx} y={cy + 5}>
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
            <b>{l.label}</b>: {l.example}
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
            Company (larger = more CBS people and speakers there; ♥ ring = in your pipeline)
          </div>
        </>
      )}
    </div>
  );
}
