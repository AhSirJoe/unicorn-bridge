export interface Env {
  DB: D1Database;
  RESUMES: R2Bucket;
  ASSETS: Fetcher;
  AUTH_MODE: "dev" | "access";
  ACCESS_TEAM_DOMAIN: string; // e.g. bridge.cloudflareaccess.com
  ACCESS_AUD: string; // Access application audience tag
  TEAM_EMAILS: string; // comma-separated: Product team view, data upload
  ANTHROPIC_API_KEY?: string;
  AI_MODEL?: string;
}
