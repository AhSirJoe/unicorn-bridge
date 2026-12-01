/*
 * Applying the student's set-up to companies: per-company roll-ups, the directory sorts and
 * the For You list. Sorts use one stated fact each; nothing here scores companies or ranks students.
 */
import type { Company, Peer, Profile, Role } from "../data/types";
import type { NetGroup } from "../components/NetSvg";
import { SECTORS } from "../data/helpers";
import {
  cbsTieCount,
  functionsHired,
  jobTypes,
  liveRoles,
  newRoles30d,
  cbsCountLabel,
  displayTitle,
  peersAt,
  peopleAt,
  peopleCards,
  roundDateValue,
  visaRollup,
  type PersonCardData,
} from "./compute";
import type { Db } from "./store";

export interface CompanyRow {
  c: Company;
  ties: number;
  cards: PersonCardData[];
  best: PersonCardData | null; // warmest person, skipping anyone busy this week when possible
  peers: Peer[];
  hired: string[];
  types: string[];
  visa: ReturnType<typeof visaRollup>;
  live: Role[];
  targetRoles: Role[]; // live roles in the student's target functions (and job types, if set)
  newRoles: number;
}

export function companyRows(db: Db, profile: Profile | null): CompanyRow[] {
  const targets = profile?.targetFunctions ?? [];
  const types = profile?.jobTypes ?? [];
  return db.companies.map((c) => {
    const cards = peopleCards(c.id, profile, db);
    const live = liveRoles(c.id, db.roles);
    const targetRoles = live
      .filter((r) => r.functionId && targets.includes(r.functionId) && (!types.length || types.includes(r.jobType)))
      .sort((a, b) => Number(profile?.needsVisa && a.visaStated === "No") - Number(profile?.needsVisa && b.visaStated === "No"));
    const top = cards[0]?.tie.strength;
    const notBusy = cards.find((p) => !p.busy && p.tie.strength === top);
    return {
      c,
      ties: cbsTieCount(c.id, db),
      cards,
      best: notBusy ?? cards[0] ?? null,
      peers: peersAt(c, db.peers),
      hired: functionsHired(c.id, db.roles),
      types: jobTypes(c.id, db.roles),
      visa: visaRollup(c.id, db.roles),
      live,
      targetRoles,
      newRoles: newRoles30d(c.id, db.roles),
    };
  });
}

export const inSectors = (c: Company, sectors: string[]) => !sectors.length || sectors.some((id) => SECTORS.find((s) => s.id === id)?.match.test(c.sector));

/** Each sort is one fact, stated in its label. */
export const SORTS: { id: string; label: string }[] = [
  { id: "ties", label: "Most CBS people" },
  { id: "round", label: "Most recent round" },
  { id: "roles", label: "Most NYC business roles" },
  { id: "raised", label: "Most raised" },
  { id: "name", label: "A to Z" },
];
const roundTime = (c: Company) => roundDateValue(c.lastRoundDate)?.getTime() ?? 0;

export function sortRows(rows: CompanyRow[], sort: string) {
  const by: Record<string, (a: CompanyRow, b: CompanyRow) => number> = {
    ties: (a, b) => b.ties - a.ties,
    round: (a, b) => roundTime(b.c) - roundTime(a.c),
    roles: (a, b) => b.live.length - a.live.length,
    raised: (a, b) => (b.c.totalRaised ?? -1) - (a.c.totalRaised ?? -1),
    name: () => 0,
  };
  const cmp = by[sort] ?? by.ties;
  return [...rows].sort((a, b) => cmp(a, b) || a.c.name.localeCompare(b.c.name));
}

export interface Door {
  row: CompanyRow;
  person: PersonCardData;
}

/**
 * For You: companies with a live role in your functions and someone there with a warm or strong
 * tie to you. Students who need sponsorship don't see companies whose matching roles all state no.
 * Listed by most recent round (one fact, stated on the page); nothing is scored.
 */
export function forYou(rows: CompanyRow[], profile: Profile | null): Door[] {
  return rows
    .filter((r) => r.targetRoles.length && r.best && r.best.tie.strength >= 2)
    .filter((r) => !(profile?.needsVisa && r.targetRoles.every((x) => x.visaStated === "No")))
    .filter((r) => inSectors(r.c, profile?.sectors ?? []))
    .sort((a, b) => roundTime(b.c) - roundTime(a.c) || a.c.name.localeCompare(b.c.name))
    .map((row) => ({ row, person: row.cards.find((p) => !p.busy && p.tie.strength >= 2) ?? row.best! }));
}

/** Companies with a path for this student, as map groups. Ordered by the student's own tie strength (never shown to anyone else). */
export function mapGroups(db: Db, profile: Profile | null, opts: { minStrength: number; onlyIds?: Set<string>; hiringOnly?: boolean; limit?: number; perCompany?: number }): NetGroup[] {
  return companyRows(db, profile)
    .filter((r) => !opts.onlyIds || opts.onlyIds.has(r.c.id))
    .filter((r) => !opts.hiringOnly || r.targetRoles.length > 0)
    .map((r) => {
      const peerNodes = [
        ...peopleAt(r.c.id, db, ["peer"]).map(({ person, position }) => ({ key: person.id, name: person.name, title: displayTitle(person, position), personId: person.id })),
        ...peersAt(r.c, db.peers).map((p) => ({ key: p.userId, name: p.name, title: `Worked at ${r.c.name}` })),
      ];
      const cards = r.cards.filter((p) => p.tie.strength >= opts.minStrength);
      return { c: r.c, cards, allCards: cards, peers: peerNodes, roles: r.targetRoles.length, cbs: r.ties, cbsLabel: cbsCountLabel(r.c.id, db) };
    })
    .filter((g) => g.cards.length || g.peers.length)
    .sort((a, b) => (b.cards[0]?.tie.strength ?? 2) - (a.cards[0]?.tie.strength ?? 2) || b.cards.length + b.peers.length - (a.cards.length + a.peers.length) || a.c.name.localeCompare(b.c.name))
    .slice(0, opts.limit ?? Infinity)
    // The canvas shows the warmest few people per company; the side panel lists everyone.
    .map((g) => ({ ...g, cards: g.cards.slice(0, opts.perCompany ?? 5) }));
}
