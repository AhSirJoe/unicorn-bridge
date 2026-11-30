/*
 * Resume reading for set-up. The file is read in memory and never stored: only what the student
 * confirms (employers and a short background) is saved to their profile.
 *  - With an AI key: Claude reads the PDF or Word text and returns where the student actually worked
 *    or interned (not clients, schools or companies merely mentioned), plus a two-sentence background.
 *  - Without a key: Word files are converted to text and matched against known employers; PDFs need the key.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { unzipSync, strFromU8 } from "fflate";
import type { Env } from "./env";

const DEFAULT_MODEL = "claude-opus-5-5";

const Parsed = z.object({
  employers: z.array(
    z.object({
      name: z.string(),
      title: z.string(),
      kind: z.enum(["job", "internship"]),
      start: z.string(),
      end: z.string(),
    })
  ),
  background: z.string(),
});
export type ParsedResume = z.infer<typeof Parsed> & { method: "ai" | "rules"; text?: string };

export function docxToText(bytes: Uint8Array): string {
  const files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
  const xml = files["word/document.xml"];
  if (!xml) throw new Error("This doesn't look like a Word document");
  return strFromU8(xml)
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const SYSTEM =
  "You read an MBA student's resume. List only the organizations where the student was employed or interned, most recent first, with their title and dates as written (use an empty string when a date isn't given). Do not list schools, clubs, clients, customers, deal targets, portfolio companies or companies the student only mentions. Use the organization's common name (for example \"EY-Parthenon\", \"J.P. Morgan\"). Then write a two-sentence background in the first person for a networking message, using only facts from the resume (roles, industries, years of experience). No adjectives about the student, no contact details.";

export async function parseResume(env: Env, file: File): Promise<ParsedResume> {
  if (file.size > 5_000_000) throw new Error("Resume must be under 5 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const isDocx = /officedocument\.wordprocessingml/.test(file.type) || /\.docx$/i.test(file.name);
  if (!isPdf && !isDocx) throw new Error("Upload a PDF or a Word (.docx) file");
  const text = isDocx ? docxToText(bytes) : null;

  if (!env.ANTHROPIC_API_KEY) {
    if (!text) throw new Error("Reading PDFs needs the AI key. Upload a Word file or paste a few lines instead.");
    return { employers: [], background: "", method: "rules", text };
  }

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  let b64 = "";
  if (isPdf) {
    for (let i = 0; i < bytes.length; i += 0x8000) b64 += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    b64 = btoa(b64);
  }
  const response = await client.beta.messages.parse({
    model: env.AI_MODEL || DEFAULT_MODEL,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(Parsed) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: isPdf
          ? [
              { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } },
              { type: "text", text: "Read this resume." },
            ]
          : [{ type: "text", text: `<resume>\n${text!.slice(0, 30000)}\n</resume>` }],
      },
    ],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("Couldn't read this resume. Try another file or paste a few lines.");
  return { ...response.parsed_output, method: "ai" };
}
