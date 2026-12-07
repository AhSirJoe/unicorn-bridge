/*
 * Data model for Unicorn Bridge (BRD Section 6, adapted to the MVP seed data v3).
 * Collected data comes from the API (/api/data); the database is Cloudflare D1.
 * Computed values (tie strength, role status, momentum, patterns) live in src/lib/compute.ts.
 */

export type ISODate = string; // "2026-11-23"
export type ISOTime = string; // full ISO timestamp

export interface ClubHelper {
  id: string; // the club's code in the CBS events calendar (e.g. TECH, FINTECH)
  name: string;
  short?: string;
}
export interface EmployerHelper {
  id: string;
  name: string;
  aliases: string[]; // other spellings that map to the same employer
}

/* ---------- People who use Bridge ---------- */
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  createdAt: ISOTime;
  resumeName?: string | null; // resume kept from set-up, reusable on interest lists
  resumeSize?: number;
}

export type JobType = "Full-time" | "Internship" | "Part-time";

export interface Profile {
  userId: string;
  program: string; // "MBA", "EMBA", "MS"
  classYear: string; // "2027"
  targetFunctions: string[]; // function ids (shared/functions.ts)
  jobTypes: JobType[];
  sectors: string[];
  needsVisa: boolean;
  clubs: string[]; // club codes
  pastEmployers: string[]; // employer names, including internships
  background: string; // used only to draft messages; never shown to employers
  peerOptIn: boolean; // classmates can see where I've worked and ask me
}

/* ---------- Collected from public sources ---------- */
export interface Company {
  id: string;
  name: string;
  oneLiner: string;
  hq: string;
  sector: string;
  stage: string | null; // as reported ("Series E", "Venture"); null when not reported
  lastRoundSize: number | null; // USD millions
  lastRoundDate: string | null; // "2026-10" or "2026-Q1"
  totalRaised: number | null;
  investors: string | null;
  valuationB: number | null; // reported, USD billions
  valuationEstimate?: boolean; // a press estimate, not a company disclosure
  /** Valuation step-up as reported (PitchBook): pre-money of the latest round ÷ post-money of the round before. */
  stepUp?: number | null;
  stepUpRounds?: string | null;
  stepUpSource?: string | null;
  priorValuationB: number | null;
  priorValuationDate: string | null;
  valuationDate: string | null;
  valuationSourceUrl: string | null;
  headcountBand: string | null; // LinkedIn-style band, e.g. "51-200"
  headcountSourceUrl: string | null;
  headcountAsOf: string | null;
  totalRaisedSourceUrl: string | null;
  priorRoundLabel: string | null;
  priorRoundDate: string | null;
  priorRoundSourceUrl: string | null;
  sourceUrl: string;
  dataSource: string;
  lastVerified: ISODate;
  linkedinUrl: string | null;
  cbsLookup: string; // "done" | "no LinkedIn page matched"
  cbsPeopleFound: number | null; // people LinkedIn lists with CBS on their profile (before our checks)
  ats: string | null;
  careersUrl: string | null;
  openRolesTotal: number | null;
  openNycBusinessRoles: number | null;
  atsChecked: string | null;
  rolesRefreshedAt: string | null;
}

export type VisaStated = "Yes" | "No" | "Not stated";
export interface Role {
  id: string;
  companyId: string;
  titleAsPosted: string;
  functionId: string | null;
  jobType: JobType;
  seniority: string | null;
  location: string;
  payStated: string; // "" when the posting states no pay
  payEvidence: string | null;
  visaStated: VisaStated;
  visaEvidence: string | null;
  postingUrl: string;
  postedDate: ISODate | null;
  source: string;
  firstSeen: ISODate;
  lastVerified: ISODate;
}

export interface Person {
  id: string;
  name: string;
  linkedinUrl: string | null;
  headline: string | null;
  cbsProgram: string | null;
  cbsClassYear: string | null;
  profileChecked: boolean;
  currentTitle: string | null;
  startMonth: string | null; // "2026-07"
  location: string | null;
  pastEmployers: string[];
  functionId: string | null;
  source: string;
  sourceUrl: string;
  lastVerified: ISODate;
}

export type CardKind = "cbs" | "peer" | "speaker";
export interface Position {
  id: string;
  personId: string;
  companyId: string;
  title: string;
  relationship: string;
  kind: CardKind;
  sourceUrl: string;
  lastVerified: ISODate;
}

export interface Affiliation {
  id: string;
  personId: string;
  type: "Campus speaker" | "Club event speaker";
  club: string | null;
  eventName: string;
  eventDate: string | null;
  sourceUrl: string | null;
}

/** A classmate who opted in to be found by where they've worked. */
export interface Peer {
  userId: string;
  name: string;
  program: string | null;
  classYear: string | null;
  employers: string[];
}

/* ---------- Created by students ---------- */
export const PIPELINE_STAGES = ["Saved", "Reached out", "In conversation", "Coffee chat", "Applied"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
export interface Saved {
  id: string;
  companyId: string;
  stage: PipelineStage;
  dateSaved: ISOTime;
  stageChanged: ISOTime;
  sortOrder?: number | null; // the student's own priority order in the pipeline (null = not placed yet)
}

export const INTERACTION_TYPES = ["Message sent", "Reply", "Coffee chat", "Follow-up"] as const;
export type InteractionType = (typeof INTERACTION_TYPES)[number];
export interface Interaction {
  id: string;
  userId: string;
  personId: string;
  companyId: string;
  type: InteractionType;
  capturedVia: "Mark as sent button" | "Logged manually";
  date: ISOTime;
  followUpDue: ISODate | null;
  note: string;
}

/** Pipeline table: a person the student reached out to. Stage follows what was logged unless the student sets it. */
export const CONTACT_STAGES = ["Reached out", "Has responded", "Chat scheduled"] as const;
export type ContactStage = (typeof CONTACT_STAGES)[number];
export interface Contact {
  personId: string;
  companyId: string;
  stage: ContactStage | null; // a manual override; null = follow the log
  note: string;
  updatedAt: ISOTime;
}
/** Pipeline table: an open role the student is tracking at a company, and how far they got. */
export const ROLE_STATUSES = ["Interested", "Applied", "Interviewing", "Offer"] as const;
export type RoleStatus = (typeof ROLE_STATUSES)[number];
export interface RoleTrack {
  companyId: string;
  roleId: string;
  roleTitle: string;
  status: RoleStatus;
  updatedAt: ISOTime;
}

export interface InterestEntry {
  id: string;
  companyId: string;
  resumeName: string;
  resumeSize: number;
  consentToShare: boolean;
  joined: ISOTime;
  removed: ISOTime | null;
}

export type FlagTarget = "Company" | "Role" | "Person";
export type FlagStatus = "Open" | "Fixed" | "Rejected";
export interface Flag {
  id: string;
  userId: string;
  targetType: FlagTarget;
  targetId: string;
  field: string;
  note: string;
  status: FlagStatus;
  created: ISOTime;
  resolved: ISODate | null;
}

/** CBS history with a company: info sessions, HQ visits, treks. */
export interface CompanyEngagement {
  id: string;
  companyId: string;
  type: string;
  title: string;
  academicYear: string | null;
  eventDate: string | null;
  organizer: string | null;
  location: string | null;
  people: string[]; // person ids who represented the company
  sourceUrl: string | null;
}
