/*
 * AI interpretation for the refresh jobs: reading posted titles into the eight functions,
 * and reading CBS event descriptions into speaker, title and company.
 *
 * Runs only when ANTHROPIC_API_KEY is set; otherwise the rules in shared/functions.ts decide.
 * The model reads and classifies. It never supplies pay or visa terms: those come only from
 * the posting text, checked in code (shared/functions.ts).
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { FUNCTIONS } from "../shared/functions";
import type { Env } from "./env";

const DEFAULT_MODEL = "claude-opus-5-5";

function client(env: Env) {
  return env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
}

const FUNCTION_GUIDE = FUNCTIONS.map((f) => `- ${f.id}: ${f.name}. ${f.definition} Examples: ${f.examples.join(", ")}. ${f.notThis}`).join("\n");

/* ---------- Titles ---------- */
const TitleBatch = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      business: z.boolean(),
      function: z.enum(["product", "strategy-ops", "deployment", "gtm", "partnerships", "growth-marketing", "finance", "cos", "none"]),
    })
  ),
});

/** Classifies titles the rules couldn't place. Returns a map keyed by the exact input title. */
export async function classifyTitlesAI(env: Env, titles: string[]): Promise<Map<string, { business: boolean; fn: string | null }>> {
  const out = new Map<string, { business: boolean; fn: string | null }>();
  const c = client(env);
  if (!c || !titles.length) return out;
  for (let i = 0; i < titles.length; i += 60) {
    const chunk = titles.slice(i, i + 60);
    const response = await c.beta.messages.parse({
      model: env.AI_MODEL || DEFAULT_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(TitleBatch) },
      system:
        "You classify job titles posted by venture-backed startups for MBA students. A business role is product, strategy and operations, deployment and customer strategy, go-to-market and sales, partnerships, growth and marketing, strategic finance, or chief of staff. Engineering, design, data science, recruiting, legal, clinical, accounting and support-desk roles are not business roles (business=false, function=none). Use these functions:\n" +
        FUNCTION_GUIDE,
      messages: [{ role: "user", content: `Classify each title. Return every title exactly as given.\n\n${chunk.map((t) => `- ${t}`).join("\n")}` }],
    });
    if (response.stop_reason === "refusal") continue;
    for (const r of response.parsed_output?.results ?? []) {
      if (chunk.includes(r.title)) out.set(r.title, { business: r.business, fn: r.business && r.function !== "none" ? r.function : null });
    }
  }
  return out;
}

/* ---------- Event speakers ---------- */
const SpeakerBatch = z.object({
  speakers: z.array(
    z.object({
      event_id: z.string(),
      name: z.string(),
      title: z.string(),
      company: z.string(),
      company_status: z.enum(["venture_backed", "pe_owned", "public", "acquired", "subsidiary", "investor", "nonprofit", "academic", "government", "consultancy", "unknown"]),
    })
  ),
});

export interface EventText {
  id: string;
  title: string;
  description: string;
}

/** Reads speakers (including panelists not named in the title) from event descriptions. */
export async function extractSpeakersAI(env: Env, events: EventText[]) {
  const c = client(env);
  if (!c || !events.length) return null;
  const all: z.infer<typeof SpeakerBatch>["speakers"] = [];
  for (let i = 0; i < events.length; i += 10) {
    const chunk = events.slice(i, i + 10);
    const response = await c.beta.messages.parse({
      model: env.AI_MODEL || DEFAULT_MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(SpeakerBatch) },
      system:
        "You read Columbia Business School event listings and list every outside speaker, panelist or moderator who works at a company. Skip CBS faculty and staff, student hosts, and people with no stated employer. Use the company they work at now. company_status: venture_backed means a privately held company funded by venture capital; use pe_owned, public, acquired or subsidiary when that applies; use unknown when the text and your knowledge don't settle it. Use only names and titles that appear in the text.",
      messages: [
        {
          role: "user",
          content: chunk.map((e) => `<event id="${e.id}">\n<title>${e.title}</title>\n<description>${e.description.slice(0, 3000)}</description>\n</event>`).join("\n\n"),
        },
      ],
    });
    if (response.stop_reason === "refusal") continue;
    all.push(...(response.parsed_output?.speakers ?? []));
  }
  return all;
}
