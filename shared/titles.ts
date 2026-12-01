/*
 * People's titles come from public LinkedIn profiles, where many are headlines:
 * "Product @ Betterment, ex-Microsoft" or "CRO @ Headway | ex-Bain". Cards always name the
 * company next to the title, so we show the role part only: "Product", "CRO".
 * The stored value is never changed; this runs when the data is sent to the app.
 */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MAX = 60;

/** The company keys a title may mention: the full name ("khealth") and, if long enough, its first word ("reflection"). */
function companyKeys(company: string): string[] {
  const keys = [norm(company)];
  const first = norm(company.split(/\s+/)[0] ?? "");
  if (first.length >= 4 && first !== keys[0]) keys.push(first);
  return keys.filter(Boolean);
}

/** Where the title starts naming the company (" at Ramp", " @ Ramp", " of K Health", ", Wonder Create"), or -1. */
function companyCut(t: string, keys: string[]): number {
  const sep = /\s*(?:\bat\b|@|\bof\b|,|\s[-–—]\s)\s*/gi;
  for (let m = sep.exec(t); m; m = sep.exec(t)) {
    const rest = norm(t.slice(m.index + m[0].length));
    if (keys.some((k) => rest.startsWith(k))) return m.index;
  }
  return -1;
}

export function cleanTitle(raw: string | null | undefined, company: string | null | undefined): string {
  if (!raw) return "";
  const keys = company ? companyKeys(company) : [];
  const segments = raw
    .replace(/\s+/g, " ")
    .split(/\s*(?:\||•|·)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!segments.length) return "";
  // Prefer the part that names this company ("BizOps @ Stuut" over "MBA Candidate @ Columbia").
  const named = keys.length ? segments.find((s) => companyCut(s, keys) > 0) : undefined;
  let t = named ?? segments[0];
  const cut = keys.length ? companyCut(t, keys) : -1;
  if (cut > 0) t = t.slice(0, cut);
  t = t
    .replace(/\s*[,(]\s*ex[- ][^)]*\)?\s*$/i, "") // ", ex-Microsoft" or "(ex-Meta)"
    .replace(/[\s,;:–—-]+$/, "")
    .trim();
  // "EliseAI team" or a title that is only the company name says nothing about the role.
  const n = norm(t);
  const key = keys.find((k) => n.startsWith(k));
  const remainder = key ? n.slice(key.length) : n;
  if (!remainder || ["team", "teammember", "employee", "staff"].includes(remainder)) return "";
  // Long titles: keep the part before a dash ("Managing Director - Head Client Solutions…" -> "Managing Director"),
  // else before the last comma that fits, else cut at a word.
  if (t.length > MAX) {
    const dash = t.search(/\s[-–—]\s/);
    const comma = t.lastIndexOf(",", MAX);
    t = dash > 0 ? t.slice(0, dash) : comma > 12 ? t.slice(0, comma) : t.slice(0, t.lastIndexOf(" ", MAX - 1)).replace(/[\s,;:&–—-]+$/, "") + "…";
  }
  return t;
}
