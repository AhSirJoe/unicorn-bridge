/*
 * Fills missing funding figures from the Launchpad project's researched seed (each round has a
 * source URL). Never overwrites a figure the Bridge seed already has, and only uses Launchpad
 * rounds older than the Bridge seed's last round as the "prior" round.
 * Run: npx tsx scripts/merge-launchpad.ts ../launchpad/seed/companies.csv
 * Writes data/curation/company_fixes_launchpad.csv (reviewed like any other curation file).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv, toCsv, type Row } from "../shared/seed";

const root = join(import.meta.dirname, "..");
const lpPath = process.argv[2] ?? join(root, "../launchpad/seed/companies.csv");
const LP = parseCsv(readFileSync(lpPath, "utf8"));
const B = parseCsv(readFileSync(join(root, "data/seed/Company.csv"), "utf8"));
const norm = (s: string) => s.toLowerCase().replace(/\.ai\b| ai\b|health/g, "").replace(/[^a-z0-9]/g, "");
const byName = new Map(LP.map((r) => [norm(r.name), r]));

interface Round { label: string; date: string; amount: number | null; val: number | null; src: string }
const roundsOf = (r: Row): Round[] =>
  (r.rounds ?? "")
    .split(";")
    .map((p) => p.split("|"))
    .filter((f) => f.length >= 5)
    .map(([label, date, amount, val, src]) => ({ label, date, amount: amount ? Number(amount) : null, val: val ? Number(val) : null, src }))
    .sort((a, b) => a.date.localeCompare(b.date));
const ym = (d: string) => d.slice(0, 7);
const before = (a: string, b: string) => {
  // b may be "2026-Q1": treat as the quarter's first month
  const q = b.match(/^(\d{4})-Q([1-4])$/);
  const bb = q ? `${q[1]}-${String((Number(q[2]) - 1) * 3 + 1).padStart(2, "0")}` : ym(b);
  return ym(a) < bb;
};

const out: Row[] = [];
const add = (company_id: string, field: string, value: string | number, reason: string) => out.push({ company_id, field, value: String(value), reason });
let matched = 0;
for (const b of B) {
  const l = byName.get(norm(b.name));
  if (!l) continue;
  matched++;
  const rs = roundsOf(l);
  const tag = `Launchpad seed (${l.name})`;
  if (!b.valuation_busd_reported) {
    const v = [...rs].reverse().find((r) => r.val);
    if (v) {
      add(b.company_id, "valuation_busd_reported", +(v.val! / 1e9).toFixed(2), `${tag}: ${v.label} ${v.date}`);
      add(b.company_id, "valuation_date", ym(v.date), tag);
      add(b.company_id, "valuation_source_url", v.src, tag);
    }
  }
  if (!b.total_raised_musd && l.total_raised_usd) add(b.company_id, "total_raised_musd", Math.round(Number(l.total_raised_usd) / 1e6), tag);
  if (!b.last_round_date && rs.length) {
    const last = rs[rs.length - 1];
    if (last.amount) {
      add(b.company_id, "last_round_size_musd", Math.round(last.amount / 1e6), `${tag}: ${last.label} ${last.date}`);
      add(b.company_id, "last_round_date", ym(last.date), tag);
      if (!b.stage) add(b.company_id, "stage", /^[A-Z]$/.test(last.label) ? `Series ${last.label}` : last.label, tag);
      b.last_round_date = ym(last.date);
      b.last_round_size_musd = String(Math.round(last.amount / 1e6));
    }
  }
  if (!b.prior_round_size_musd && b.last_round_date) {
    const prior = [...rs].reverse().find((r) => r.amount && before(r.date, b.last_round_date));
    if (prior && Math.round(prior.amount! / 1e6) !== Number(b.last_round_size_musd)) {
      add(b.company_id, "prior_round_size_musd", Math.round(prior.amount! / 1e6), `${tag}: ${prior.label} ${prior.date}`);
      add(b.company_id, "prior_round_label", /^[A-Z]$/.test(prior.label) ? `Series ${prior.label}` : prior.label, tag);
      add(b.company_id, "prior_round_date", ym(prior.date), tag);
      add(b.company_id, "prior_round_source_url", prior.src, tag);
      if (prior.val && !b.valuation_busd_reported) add(b.company_id, "prior_valuation_busd", +(prior.val / 1e9).toFixed(2), tag);
    }
  }
}
writeFileSync(join(root, "data/curation/company_fixes_launchpad.csv"), toCsv(out, ["company_id", "field", "value", "reason"]));
console.log(`Matched ${matched} of ${B.length} companies; wrote ${out.length} field fills`);
