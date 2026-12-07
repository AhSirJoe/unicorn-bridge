/*
 * Builds the seed for the database from data/seed (Arthur's v3 CSVs, untouched) plus the
 * reviewed changes in data/curation. Writes:
 *   data/build/*.csv   the merged v3.1 files (the same format the Data upload page accepts)
 *   data/build/seed.sql
 * Run: npm run db:seed:local
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { buildBundle, bundleToSql, insertSql, parseCsv, toCsv, type Row } from "../shared/seed";

const root = join(import.meta.dirname, "..");
const seedDir = join(root, "data/seed");
const curDir = join(root, "data/curation");
const outDir = join(root, "data/build");
const read = (p: string) => (existsSync(p) ? parseCsv(readFileSync(p, "utf8")) : []);

const Company = read(join(seedDir, "Company.csv"));
const Person = read(join(seedDir, "Person.csv"));
const Position = read(join(seedDir, "Position.csv"));
const Role = read(join(seedDir, "Role.csv"));
if (!Company.length) {
  console.error("data/seed/Company.csv not found. Unzip bridge_seed_data_v3.zip into data/seed first.");
  process.exit(1);
}

const changes: string[] = [];

// Companies added after the v3 seed (researched, sourced), e.g. a European company with a real NYC hub.
for (const c of read(join(curDir, "companies_added.csv"))) {
  if (Company.some((x) => x.company_id === c.company_id || x.name.toLowerCase() === c.name.toLowerCase())) throw new Error(`companies_added: ${c.name} is already in the seed`);
  for (const k of Object.keys(Company[0])) c[k] ??= "";
  Company.push(c);
  changes.push(`Company ${c.company_id} (${c.name}) added: ${c.data_source}`);
}

// Person extras (structured fields for checked profiles)
for (const e of read(join(curDir, "person_extras.csv"))) {
  const p = Person.find((x) => x.person_id === e.person_id);
  if (!p) throw new Error(`person_extras: unknown ${e.person_id}`);
  for (const k of ["current_title", "start_month", "location", "past_employers", "function"]) p[k] = e[k] ?? "";
  if (e.cbs_program) p.cbs_program = e.cbs_program;
  changes.push(`Person ${e.person_id} (${p.name}): added title, start month, city, past employers, function`);
}
for (const p of Person) for (const k of ["current_title", "start_month", "location", "past_employers", "function"]) p[k] ??= "";

// Who is shown (decision 2026-11-30: exchange students shown)
for (const o of read(join(curDir, "show_overrides.csv"))) {
  for (const x of Position.filter((x) => x.person_id === o.position_person_id)) {
    x.show_on_card = o.show_on_card;
    changes.push(`Position ${x.position_id}: show_on_card = ${o.show_on_card} (${o.reason})`);
  }
}

// Company and role fixes
// Later files win: hand fixes, then Launchpad's researched rounds, then new research (each with its source).
const companyFixes = [...read(join(curDir, "company_fixes.csv")), ...read(join(curDir, "company_fixes_launchpad.csv")), ...read(join(curDir, "company_fixes_research.csv"))];
for (const f of companyFixes) {
  const c = Company.find((x) => x.company_id === f.company_id);
  if (!c) throw new Error(`company_fixes: unknown ${f.company_id}`);
  c[f.field] = f.value;
  changes.push(`Company ${f.company_id} (${c.name}): ${f.field} = "${f.value}" (${f.reason})`);
}
const FUNDING_EXTRA = ["prior_valuation_busd", "prior_valuation_date", "valuation_date", "valuation_source_url", "prior_round_label", "prior_round_date", "prior_round_source_url", "headcount_band", "headcount_source_url", "headcount_as_of", "total_raised_source_url", "valuation_estimate", "step_up", "step_up_rounds", "step_up_source"];
for (const c of Company) for (const k of FUNDING_EXTRA) c[k] ??= "";
for (const f of read(join(curDir, "role_fixes.csv"))) {
  const r = Role.find((x) => x.role_id === f.role_id);
  if (!r) throw new Error(`role_fixes: unknown ${f.role_id}`);
  r[f.field] = f.value;
  changes.push(`Role ${f.role_id} (${r.title_as_posted}): ${f.field} = "${f.value}" (${f.reason})`);
}

const Affiliation = read(join(curDir, "affiliations.csv"));
const Engagement = read(join(curDir, "engagement.csv"));
const { bundle, report } = buildBundle({ Company, Person, Position, Role, Affiliation, Engagement });

mkdirSync(outDir, { recursive: true });
const drop = (rows: Row[], cols: string[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !cols.includes(k))));
writeFileSync(join(outDir, "Company.csv"), toCsv(Company));
writeFileSync(join(outDir, "Person.csv"), toCsv(drop(Person, ["connection_degree_to_arthur", "verification_note"])));
writeFileSync(join(outDir, "Position.csv"), toCsv(Position));
writeFileSync(join(outDir, "Role.csv"), toCsv(Role));
if (Affiliation.length) writeFileSync(join(outDir, "Affiliation.csv"), toCsv(Affiliation));
if (Engagement.length) writeFileSync(join(outDir, "Engagement.csv"), toCsv(Engagement));
writeFileSync(join(outDir, "CHANGES.md"), `# Changes applied on top of seed v3\n\n${changes.map((c) => `- ${c}`).join("\n")}\n`);

console.log(JSON.stringify(report, null, 2));
if (!report.ok) process.exit(1);
// Speaker ties read from the public CBS events feed and reviewed by hand (2026-11-30).
const speakers = read(join(curDir, "speaker_candidates.csv")).map((s, i) => ({
  id: `cur-${s.event_id}-${i}`,
  event_id: s.event_id,
  event_date: s.event_date,
  club: s.club,
  event_title: s.event_title,
  speaker_name: s.speaker_name,
  speaker_title: s.speaker_title,
  company_name: s.company_name,
  company_status: s.company_status,
  startup: s.startup,
  company_id: Company.find((c) => c.name.toLowerCase() === s.company_name.toLowerCase())?.company_id ?? null,
  decision: s.decision,
  reason: s.reason,
  source: "curated",
  created_at: new Date().toISOString(),
}));
const sql = [...bundleToSql(bundle, { replaceRoles: false }), "DELETE FROM speaker_candidate WHERE source = 'curated';", ...insertSql("speaker_candidate", speakers)];
writeFileSync(join(outDir, "seed.sql"), sql.join("\n") + "\n");
console.log(`Wrote data/build/seed.sql (${changes.length} curated changes)`);
