import type { ClubHelper, EmployerHelper } from "./types";
export { FUNCTIONS, fnName, fnShort, fnDef } from "../../shared/functions";

/* Clubs a student can pick at set-up. Ids are the club codes used in CBS's public events
   calendar, so "spoke at a club you're in" matches events exactly. Names as the clubs use them. */
export const CLUBS: ClubHelper[] = [
  { id: "TECH", name: "Tech Club" },
  { id: "AIC", name: "AI Club" },
  { id: "FINTECH", name: "FinTech & Blockchain Club" },
  { id: "PMC", name: "Product Marketing Club" },
  { id: "MAC", name: "Marketing Association (MAC)", short: "MAC" },
  { id: "MMA", name: "Media Management Association (MMA)", short: "MMA" },
  { id: "CEO", name: "Columbia Entrepreneurs Organization (CEO)", short: "Columbia Entrepreneurs Organization" },
  { id: "VCC", name: "Venture Capital Club" },
  { id: "PEC", name: "Private Equity Club" },
  { id: "IBC", name: "Investment Banking Club" },
  { id: "CETA", name: "Entrepreneurship Through Acquisition Club" },
  { id: "MCA", name: "Management Consulting Association" },
  { id: "SEC", name: "Social Enterprise Club (SEC)", short: "Social Enterprise Club" },
  { id: "GREEN", name: "Green Business Club" },
  { id: "ENERGY", name: "Energy & Infrastructure Club" },
  { id: "HCIA", name: "Health Care Industry Association" },
  { id: "HWC", name: "Health & Wellness Club" },
  { id: "RLGC", name: "Retail & Luxury Goods Club (RLG)", short: "RLG Club" },
  { id: "REA", name: "Real Estate Association" },
  { id: "HTA", name: "Hospitality & Travel Association" },
  { id: "ATC", name: "Automotive & Transportation Club" },
  { id: "ESPORTS", name: "Gaming & ESports Club" },
  { id: "FBC", name: "Family Business Club" },
  { id: "SBCP", name: "Small Business Consulting Program" },
  { id: "CWIB", name: "Columbia Women in Business (CWiB)", short: "CWiB" },
  { id: "BBSA", name: "Black Business Student Association" },
  { id: "HBA", name: "Hispanic Business Association" },
  { id: "ABA", name: "Asian Business Association" },
  { id: "ABC", name: "Africa Business Club" },
  { id: "LABA", name: "Latin American Business Association" },
  { id: "KOREAN", name: "Korean Business Association" },
  { id: "JBA", name: "Japanese Business Association (JBA)", short: "Japanese Business Association" },
  { id: "GCS", name: "Greater China Society" },
  { id: "MENA", name: "MENA Club" },
  { id: "TBC", name: "Brazil Club" },
  { id: "CLUBCO", name: "Club Colombia" },
  { id: "ITALIAN", name: "Italian Club" },
  { id: "EUROPEAN", name: "European Society" },
  { id: "HELLENIC", name: "Hellenic Business Society" },
  { id: "JBSA", name: "Jewish Business Students Association (JBSA)", short: "Jewish Business Students Association" },
];
/** Events that are CBS-wide rather than a club's (conferences, centers). */
export const CAMPUS_EVENTS: Record<string, string> = {
  ALLEYCON: "AlleyCon",
  DFI: "Digital Future Initiative",
  TAMERCENTER: "Tamer Institute",
  "AC-RELATION": "CBS Alumni Relations",
  WDEM: "Deming Center",
};

export const clubName = (id: string) => CLUBS.find((c) => c.id === id)?.name ?? CAMPUS_EVENTS[id] ?? id;
export const clubShort = (id: string) => {
  const c = CLUBS.find((x) => x.id === id);
  return c?.short ?? c?.name ?? CAMPUS_EVENTS[id] ?? id;
};

/* Sectors a student can follow (set-up). Matched against Company.sector. */
export const SECTORS: { id: string; name: string; match: RegExp }[] = [
  { id: "ai", name: "AI", match: /\bai\b/i },
  { id: "fintech", name: "Fintech & crypto", match: /fintech|crypto|payments|banking|wealth|insur/i },
  { id: "health", name: "Health tech", match: /health|bio|care/i },
  { id: "enterprise", name: "Enterprise & dev tools", match: /enterprise|developer|cyber|saas|infrastructure|data/i },
  { id: "consumer", name: "Consumer & marketplaces", match: /consumer|marketplace|retail|food|travel|media/i },
  { id: "climate", name: "Climate & energy", match: /climate|energy/i },
  { id: "proptech", name: "Real estate & proptech", match: /prop|real estate|housing/i },
];

/* Employer_Helper: shared by students and people, so "EY" and "EY-Parthenon" match. */
export const EMPLOYERS: EmployerHelper[] = [
  { id: "mckinsey", name: "McKinsey & Company", aliases: ["McKinsey", "McK", "McKinsey and Company"] },
  { id: "bcg", name: "Boston Consulting Group", aliases: ["BCG", "The Boston Consulting Group"] },
  { id: "bain", name: "Bain & Company", aliases: ["Bain", "Bain and Company"] },
  { id: "deloitte", name: "Deloitte", aliases: ["Deloitte Consulting", "Monitor Deloitte"] },
  { id: "accenture", name: "Accenture", aliases: ["Accenture Strategy"] },
  { id: "ey", name: "EY-Parthenon", aliases: ["EY", "Ernst & Young", "EY Parthenon", "EYP", "Ernst and Young", "Parthenon"] },
  { id: "pwc", name: "PwC", aliases: ["PricewaterhouseCoopers", "Strategy&"] },
  { id: "kearney", name: "Kearney", aliases: ["A.T. Kearney", "AT Kearney"] },
  { id: "oliverwyman", name: "Oliver Wyman", aliases: [] },
  { id: "goldman", name: "Goldman Sachs", aliases: ["GS", "Goldman"] },
  { id: "jpm", name: "J.P. Morgan", aliases: ["JPMorgan", "JP Morgan", "JPM", "JPMorgan Chase", "JPMorganChase", "Chase"] },
  { id: "morganstanley", name: "Morgan Stanley", aliases: ["MS"] },
  { id: "citi", name: "Citi", aliases: ["Citigroup", "Citibank"] },
  { id: "bofa", name: "Bank of America", aliases: ["BofA", "BofA Securities", "Merrill Lynch", "BAML"] },
  { id: "cowen", name: "Cowen", aliases: ["TD Cowen"] },
  { id: "evercore", name: "Evercore", aliases: [] },
  { id: "lazard", name: "Lazard", aliases: [] },
  { id: "blackrock", name: "BlackRock", aliases: [] },
  { id: "amex", name: "American Express", aliases: ["Amex"] },
  { id: "ubs", name: "UBS", aliases: ["UBS Investment Bank"] },
  { id: "barclays", name: "Barclays", aliases: [] },
  { id: "deutsche", name: "Deutsche Bank", aliases: ["DB"] },
  { id: "wellsfargo", name: "Wells Fargo", aliases: [] },
  { id: "capitalone", name: "Capital One", aliases: [] },
  { id: "moelis", name: "Moelis & Company", aliases: ["Moelis"] },
  { id: "pjt", name: "PJT Partners", aliases: ["PJT"] },
  { id: "centerview", name: "Centerview Partners", aliases: ["Centerview"] },
  { id: "blackstone", name: "Blackstone", aliases: [] },
  { id: "kkr", name: "KKR", aliases: [] },
  { id: "citadel", name: "Citadel", aliases: [] },
  { id: "bridgewater", name: "Bridgewater Associates", aliases: ["Bridgewater"] },
  { id: "google", name: "Google", aliases: ["Alphabet"] },
  { id: "amazon", name: "Amazon", aliases: ["AWS", "Amazon Web Services"] },
  { id: "meta", name: "Meta", aliases: ["Facebook"] },
  { id: "microsoft", name: "Microsoft", aliases: [] },
  { id: "apple", name: "Apple", aliases: [] },
  { id: "salesforce", name: "Salesforce", aliases: [] },
  { id: "cloudflare", name: "Cloudflare", aliases: [] },
  { id: "nvidia", name: "NVIDIA", aliases: ["Nvidia"] },
  { id: "openai", name: "OpenAI", aliases: ["Open AI"] },
  { id: "anthropic", name: "Anthropic", aliases: [] },
  { id: "linkedin", name: "LinkedIn", aliases: ["Linkedin"] },
  { id: "netflix", name: "Netflix", aliases: [] },
  { id: "spotify", name: "Spotify", aliases: [] },
  { id: "airbnb", name: "Airbnb", aliases: [] },
  { id: "shopify", name: "Shopify", aliases: [] },
  { id: "oracle", name: "Oracle", aliases: [] },
  { id: "ibm", name: "IBM", aliases: [] },
  { id: "adobe", name: "Adobe", aliases: [] },
  { id: "snowflake", name: "Snowflake", aliases: [] },
  { id: "palantir", name: "Palantir", aliases: ["Palantir Technologies"] },
  { id: "databricks", name: "Databricks", aliases: [] },
  { id: "elevenlabs", name: "ElevenLabs", aliases: ["Eleven Labs"] },
  { id: "uber", name: "Uber", aliases: [] },
  { id: "stripe", name: "Stripe", aliases: [] },
  { id: "circle", name: "Circle", aliases: ["Circle Internet Financial"] },
  { id: "paypal", name: "PayPal", aliases: ["Paypal"] },
  { id: "mastercard", name: "Mastercard", aliases: ["MasterCard"] },
  { id: "bloomberg", name: "Bloomberg", aliases: ["Bloomberg LP"] },
  { id: "kira", name: "Kira Systems", aliases: ["Kira"] },
  { id: "draftwise", name: "DraftWise", aliases: [] },
  { id: "cooley", name: "Cooley", aliases: ["Cooley LLP"] },
  { id: "pg", name: "Procter & Gamble", aliases: ["P&G", "Procter and Gamble"] },
  { id: "unilever", name: "Unilever", aliases: [] },
  { id: "loreal", name: "L'Oréal", aliases: ["L'Oreal", "Loreal"] },
  { id: "lvmh", name: "LVMH", aliases: [] },
  { id: "pfizer", name: "Pfizer", aliases: [] },
  { id: "jnj", name: "Johnson & Johnson", aliases: ["J&J", "Johnson and Johnson"] },
  { id: "pepsico", name: "PepsiCo", aliases: ["Pepsi"] },
  { id: "nike", name: "Nike", aliases: [] },
  { id: "tfa", name: "Teach For America", aliases: ["TFA"] },
  { id: "usarmy", name: "U.S. Army", aliases: ["US Army", "Army"] },
];

/** One key per employer, so different spellings compare equal. */
export function employerKey(name: string): string {
  const q = name.trim().toLowerCase();
  const hit = EMPLOYERS.find((e) => e.name.toLowerCase() === q || e.aliases.some((a) => a.toLowerCase() === q));
  return hit ? hit.id : q.replace(/[,.]|\b(inc|llc|llp|ltd|corp|co)\b/g, "").replace(/\s+/g, " ").trim();
}
export const employerDisplay = (name: string) => EMPLOYERS.find((e) => e.id === employerKey(name))?.name ?? name.trim();
export function matchEmployer(input: string): EmployerHelper | undefined {
  const k = employerKey(input);
  return EMPLOYERS.find((e) => e.id === k);
}

/**
 * Employers named in free text, used only when the AI isn't available. Matches the curated list
 * case-sensitively (proper nouns only), so "unit" or "strategy and operations" never match.
 * Directory company names are not scanned: many are ordinary words (Unit, Rain, Basis, Public).
 */
export function employersInText(text: string): string[] {
  if (!text.trim()) return [];
  const found: string[] = [];
  for (const e of EMPLOYERS) {
    const hit = [e.name, ...e.aliases]
      .filter((n) => n.length >= 3 || /[&.]/.test(n))
      .some((n) => new RegExp(`(^|[^A-Za-z])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(text));
    if (hit) found.push(e.name);
  }
  return found;
}
