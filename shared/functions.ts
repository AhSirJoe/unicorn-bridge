/*
 * The business functions a CBS student can target, and the rules that read a posted
 * title (or a person's title) into one of them. The same eight labels classify roles
 * and people, so "works in the function you want" means the same thing everywhere.
 *
 * Rules run first and handle most titles. When an AI key is configured, titles the rules
 * cannot place go to the model, and every answer is cached by title.
 */

export type FunctionId =
  | "product"
  | "strategy-ops"
  | "deployment"
  | "gtm"
  | "partnerships"
  | "growth-marketing"
  | "finance"
  | "cos";

export interface FunctionDef {
  id: FunctionId;
  name: string;
  short: string;
  definition: string;
  examples: string[];
  notThis: string;
}

export const FUNCTIONS: FunctionDef[] = [
  {
    id: "product",
    name: "Product",
    short: "Product",
    definition: "Decides what gets built and why, and gets it shipped.",
    examples: ["Product Manager", "Product Operations", "Technical PM", "Product Strategy"],
    notThis: "Product marketing is Growth & Marketing.",
  },
  {
    id: "strategy-ops",
    name: "Strategy & Operations",
    short: "Strategy & Ops",
    definition: "Runs the business from the inside: planning, analysis, operating cadence and special projects.",
    examples: ["BizOps", "Strategy & Operations", "AI Operations", "Program Manager", "Strategic Programs"],
    notThis: "Working mostly with customers is Deployment & Customer Strategy.",
  },
  {
    id: "deployment",
    name: "Deployment & Customer Strategy",
    short: "Deployment & Customer",
    definition: "Makes customers successful after the sale: scoping, rollout, adoption and expansion. The fastest-growing MBA role at AI startups.",
    examples: ["Forward Deployed Strategist", "Engagement Manager", "AI Strategist", "Implementation", "Customer Success", "Solutions"],
    notThis: "Carrying a new-sales quota is Go-to-market & Sales.",
  },
  {
    id: "gtm",
    name: "Go-to-market & Sales",
    short: "GTM & Sales",
    definition: "Wins new revenue and designs how the company sells.",
    examples: ["Account Executive", "GTM Strategy", "Sales Strategy", "Revenue Operations", "Head of Sales"],
    notThis: "Deals with other companies (not customers) are Partnerships & BD.",
  },
  {
    id: "partnerships",
    name: "Partnerships & BD",
    short: "Partnerships & BD",
    definition: "Builds deals with other companies: platforms, channels, alliances and distribution.",
    examples: ["Strategic Partnerships", "Business Development", "Alliances", "Channel Partnerships", "Partner Enablement"],
    notThis: "Selling to end customers is Go-to-market & Sales.",
  },
  {
    id: "growth-marketing",
    name: "Growth & Marketing",
    short: "Growth & Marketing",
    definition: "Creates demand: acquisition, activation, positioning and brand.",
    examples: ["Growth", "Product Marketing", "Lifecycle", "Brand", "Narrative / Content"],
    notThis: "Sales pipeline ownership is Go-to-market & Sales.",
  },
  {
    id: "finance",
    name: "Strategic Finance & Corp Dev",
    short: "Finance & Corp Dev",
    definition: "Owns the numbers and the capital: planning, unit economics, M&A and investors.",
    examples: ["Strategic Finance", "FP&A", "BizFin", "Corporate Development", "Investor Relations"],
    notThis: "Accounting and controller roles are not counted as business roles here.",
  },
  {
    id: "cos",
    name: "Chief of Staff & Founding Generalist",
    short: "Chief of Staff",
    definition: "Works across everything for a leader or founder, often as the first business hire.",
    examples: ["Chief of Staff", "Founder's Associate", "Founding Operator", "First Business Hire", "Generalist"],
    notThis: "A defined single-function role belongs to that function.",
  },
];

export const FUNCTION_IDS = FUNCTIONS.map((f) => f.id);
export const fnDef = (id: string) => FUNCTIONS.find((f) => f.id === id);
export const fnName = (id: string) => fnDef(id)?.name ?? (id === "other" ? "Other business" : id);
export const fnShort = (id: string) => fnDef(id)?.short ?? fnName(id);

/** Seed Role.csv labels → our ids. */
export const SEED_FUNCTION_MAP: Record<string, FunctionId> = {
  "Customer / Deployment": "deployment",
  Product: "product",
  "Strategy & Operations": "strategy-ops",
  "Partnerships / BD": "partnerships",
  "Sales / GTM": "gtm",
};

/* ---------- Title rules ---------- */

/** Titles that are not business roles (engineering, design, recruiting, legal, clinical, support desk). */
const NON_BUSINESS =
  /\b(engineer\w*|developer|software|swe\b|sre\b|devops|data scientist|machine learning|ml\b|research scientist|researcher|scientist|designer|design\b|ux\b|ui\b|recruit\w*|talent acquisition|talent partner|sourcer|counsel|people (operations|ops|programs?|business partner|partner|team|experience)|human resources|hr\b|hrbp|total rewards|benefits (specialist|manager|analyst)|revenue cycle|billing|claims|privacy|grc\b|governance, risk|risk and compliance|compliance (officer|manager|associate|analyst)|medical coder|coding specialist|attorney|lawyer|paralegal|compliance analyst|nurse|physician|clinical|clinician|therapist|pharmacist|medical director|md\b|security analyst|it support|helpdesk|help desk|technician|support specialist|support agent|accountant|accounting|controller|payroll|bookkeep|tax\b|audit|warehouse|driver|courier|chef|cook|barista|store associate|retail associate|receptionist|executive assistant|office manager|intern, engineering|qa\b|quality assurance|architect)\b/i;

const RULES: [FunctionId, RegExp][] = [
  ["cos", /\b(chief of staff|founder'?s (associate|office)|office of the ceo|founding (operator|generalist|business)|first business hire|generalist)\b/i],
  ["growth-marketing", /\bproduct marketing\b/i],
  ["finance", /\b(strategic finance|fp&a|fp and a|financial planning|bizfin|business finance|finance|corporate development|corp dev|investor relations|treasury|m&a)\b/i],
  ["deployment", /\b(forward[- ]deployed|deployment|deployed|engagement (manager|director|lead)|implementation|onboarding|customer (success|activation|experience|strategy|outcomes|solutions)|client (success|strategy|solutions|management)|member experience|partner experience|solutions? (consultant\w*|consulting|strategist|lead|manager)|ai strategist|strategist|account manag\w*|technical account|value (consultant|advisor)|professional services|delivery (manager|lead))\b/i],
  ["partnerships", /\b(partnerships?|partner (manager|enablement|success|development|marketing)|business development|bd\b|bdr|alliances?|channels?|ecosystem|distribution|consultant relations)\b/i],
  ["gtm", /\b(account executive|ae\b|sales|gtm|go-to-market|go to market|revenue|rev ?ops|enablement|seller|business representative|sdr|commercial|territory|enterprise (account|executive|coverage)|coverage|deal desk|regional director|strategic accounts?|key accounts?)\b/i],
  ["product", /\b(product (manager|lead|owner|operations|ops|director|strategy)|head of product|director of product|vp,? product|pm\b|group product|technical program manager)\b/i],
  ["growth-marketing", /\b(growth|marketing|brand|lifecycle|content|narratives?|storytelling|communications|comms|community|demand gen\w*|analyst relations|seo|social media|pr\b|public relations|creative strategist)\b/i],
  ["strategy-ops", /\b(strategy|strategic|operations|bizops|biz ops|business operations|program manager|programs|special projects|ops\b|operator|planning|analytics|business analyst|data analyst|product analyst|insights|policy|business functions)\b/i],
];

export interface TitleClass {
  business: boolean;
  fn: FunctionId | "other" | null;
  source: "rules" | "ai" | "human";
}

export function classifyTitleByRules(title: string): TitleClass | null {
  const t = title.replace(/[–—]/g, "-");
  // Engineering, design, recruiting and similar roles are excluded even when they name a business area ("Software Engineer, Growth").
  if (NON_BUSINESS.test(t)) return { business: false, fn: null, source: "rules" };
  for (const [fn, re] of RULES) if (re.test(t)) return { business: true, fn, source: "rules" };
  return null; // unknown: AI (if configured) decides; otherwise treated as not business
}

/** Executive and short-form titles that people use on profiles but postings rarely do ("CRO @ Headway", "Product @ Cyera"). */
const PERSON_RULES: [FunctionId, RegExp][] = [
  ["finance", /\b(cfo|chief financial officer)\b/i],
  ["gtm", /\b(cro|chief revenue officer|chief commercial officer)\b/i],
  ["partnerships", /\b(cbo|chief business officer|new markets)\b/i],
  ["deployment", /\b(chief customer officer|deployments)\b/i],
  ["strategy-ops", /\b(coo|chief operating officer|(?<!vice[- ])president|general manager|gm)\b/i],
  ["product", /^\s*product\b(?! marketing)/i],
];

/** A person's function from their structured title or LinkedIn headline: the role part only ("CRO @ Headway | ex-Bain" reads "CRO"). */
export function personFunctionByRules(text: string): FunctionId | "other" {
  const role = text.split(/\s+(?:@|at)\s+|\s*[|•·]\s*|,\s+/i)[0] ?? "";
  for (const t of [role, text]) {
    if (!t.trim() || NON_BUSINESS.test(t)) continue;
    for (const [fn, re] of PERSON_RULES) if (re.test(t)) return fn;
    const r = classifyTitleByRules(t);
    if (r?.business && r.fn) return r.fn;
  }
  return "other";
}

const NOT_EMPLOYER = /^(co-?founder|founder|consultant|banker|operator|(angel )?investor|vc|pe|mba|cbs|columbia|startup|big ?tech|faang)$/i;
const ROLE_WORDS = "ceo|cfo|coo|cro|cto|svp|evp|vp|head|director|partner|principal|manager|associate|consultant|analyst|pm";
const ROLE_WORDS_LEAD = new RegExp(`^(?:(?:${ROLE_WORDS})\\b\\s*)+(?:of\\s+\\w+\\s+)?`, "i");
const ROLE_WORDS_TRAIL = new RegExp(`(?:\\s+(?:${ROLE_WORDS}))+$`, "i");
/** Past employers a public headline names ("ex-Bain", "(ex-Meta)", "Former Reddit, Google, Linkedin"). */
export function pastEmployersFromHeadline(headline: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (headline ?? "").matchAll(/\b(?:ex|former(?:ly)?)(?:[- ]+(?:at\s+)?)([^|()•]+)/gi)) {
    for (const raw of m[1].split(/,|\/|&(?=\s)|\band\b/)) {
      // "ex-SVP of Product @ Oscar" reads "Oscar"; "ex-CEO Expedia" reads "Expedia"; "Ex-BCG Partner" reads "BCG".
      const name = raw.split(/\s+(?:@|at)\s+/i).pop()!.trim().replace(ROLE_WORDS_LEAD, "").replace(ROLE_WORDS_TRAIL, "").replace(/[.\s]+$/, "");
      if (name && /^[A-Z0-9]/.test(name) && name.split(/\s+/).length <= 3 && !NOT_EMPLOYER.test(name)) out.push(name);
    }
  }
  return [...new Set(out)];
}

/* ---------- Posting attributes ---------- */

export type JobType = "Full-time" | "Internship" | "Part-time";

export function jobTypeOf(title: string, employmentType?: string | null): JobType {
  const s = `${title} ${employmentType ?? ""}`;
  if (/intern|summer associate|fellowship|co-?op/i.test(s)) return "Internship";
  if (/part[- ]?time|contract|temporary|fractional/i.test(s)) return "Part-time";
  return "Full-time";
}

export type Seniority = "Early" | "Mid" | "Senior" | "Leadership";
export function seniorityOf(title: string): Seniority {
  if (/\b(chief|vp|vice president|head of|director|general manager|president|partner)\b/i.test(title)) return "Leadership";
  if (/\b(senior|sr\.?|lead|principal|staff|manager ii|manager iii)\b/i.test(title)) return "Senior";
  if (/\b(associate|analyst|coordinator|junior|intern|fellow|representative)\b/i.test(title)) return "Early";
  return "Mid";
}

const NYC = /\b(new york|nyc|manhattan|brooklyn|queens|ny,? ny|new york city|jersey city)\b/i;
const US_REMOTE = /\b(remote)\b.*\b(us|usa|united states|u\.s\.|north america|americas)\b|\b(us|usa|united states|u\.s\.)\b.*\bremote\b|^remote$/i;
const NON_US = /\b(london|uk|united kingdom|england|scotland|ireland|belgium|brussels|austria|vienna|czech|prague|romania|ukraine|new zealand|barcelona|europe|emea|madrid|stockholm|paris|berlin|amsterdam|dublin|toronto|canada|india|bangalore|bengaluru|singapore|sydney|australia|tokyo|japan|brazil|são paulo|sao paulo|mexico|tel aviv|israel|apac|latam|turkey|türkiye|istanbul|uae|united arab emirates|dubai|abu dhabi|saudi|riyadh|ksa|qatar|middle east|mena|africa|germany|munich|france|spain|italy|milan|poland|warsaw|netherlands|nordics|dach|benelux|korea|seoul|china|hong kong|taiwan|philippines|indonesia|vietnam|argentina|chile|colombia|portugal|lisbon|switzerland|zurich|sweden|norway|denmark|finland)\b/i;

/**
 * True for postings in New York or remote within the US. A remote posting whose title names another
 * market ("Sales Development - Turkey", "Account Executive - UAE") is not a US role, even when the
 * board only says "Remote".
 */
export function isNycOrRemoteUS(locations: string[], isRemote = false, title = ""): boolean {
  if (locations.some((l) => NYC.test(l))) return true;
  if (NON_US.test(title)) return false;
  if (isRemote && !locations.some((l) => NON_US.test(l))) return true;
  return locations.some((l) => US_REMOTE.test(l) && !NON_US.test(l));
}

export function normalizeLocation(locations: string[], isRemote = false): string {
  if (locations.some((l) => NYC.test(l))) return isRemote ? "New York or remote (US)" : "New York";
  if (isRemote) return "Remote (US)";
  return locations[0] ?? "";
}

/* ---------- Pay and visa: only what the posting states ---------- */

/** Finds an explicit pay range in posting text. Returns the exact sentence fragment as evidence. */
export function payFromText(text: string): { pay: string; evidence: string } | null {
  const m = text.match(/\$\s?\d{2,3}(?:,\d{3}|\s?[kK])(?:\s?(?:-|–|—|to)\s?\$?\s?\d{2,3}(?:,\d{3}|\s?[kK]))?(?:\s?(?:USD|per year|\/yr|annually|base|OTE))?/);
  if (!m) return null;
  const i = m.index ?? 0;
  const evidence = text.slice(Math.max(0, i - 80), Math.min(text.length, i + m[0].length + 60)).replace(/\s+/g, " ").trim();
  return { pay: m[0].replace(/\s+/g, " ").trim(), evidence };
}

const VISA_NO = /\b(unable to|cannot|can ?not|can't|do(es)? not|will not|won't|not able to)\s+(provide |offer )?(visa )?sponsor(ship)?|no (visa )?sponsorship|sponsorship (is )?not (available|provided|offered)|must be (legally )?authori[sz]ed to work in the (u\.?s\.?|united states) without (the need for )?(current or future )?(visa )?sponsorship/i;
const VISA_YES = /\b(will|can|are able to|is able to|we)\s+(provide |offer |support )?(visa|h-?1b|work visa|immigration) sponsorship|\b(we|will|can)\s+sponsor\s+(visas?|h-?1b|work visas?|employment visas?)|visa sponsorship (is )?(available|provided|offered|supported)|h-?1b sponsorship (is )?(available|provided|offered)|sponsor(ship)? (for|of) (work )?visas? (is )?(available|offered)/i;

/** "Yes" / "No" only from explicit wording, with the exact phrase as evidence. Otherwise "Not stated". */
export function visaFromText(text: string): { visa: "Yes" | "No" | "Not stated"; evidence: string } {
  const flat = text.replace(/\s+/g, " ");
  const no = flat.match(VISA_NO);
  if (no) return { visa: "No", evidence: around(flat, no.index ?? 0, no[0].length) };
  const yes = flat.match(VISA_YES);
  if (yes) return { visa: "Yes", evidence: around(flat, yes.index ?? 0, yes[0].length) };
  return { visa: "Not stated", evidence: "" };
}
const around = (t: string, i: number, n: number) => t.slice(Math.max(0, i - 60), Math.min(t.length, i + n + 60)).trim();

export function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&mdash;|&ndash;/g, "-")
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
}
