import { useRef, useState } from "react";
import { api, useBridge, useToast } from "../lib/store";

const TABLES: { key: string; label: string; hint: string }[] = [
  { key: "Company", label: "Companies", hint: "names, funding, job boards" },
  { key: "Person", label: "Alumni and people", hint: "names, titles, CBS program" },
  { key: "Position", label: "Who works where", hint: "person → company, show on card" },
  { key: "Affiliation", label: "Speakers", hint: "CBS event speakers" },
  { key: "Engagement", label: "CBS events with companies", hint: "info sessions, HQ visits" },
];

interface Result {
  report: { ok: boolean; errors: string[]; warnings: string[]; counts: Record<string, number> };
  changes: Record<string, { added: number; kept: number; removed: number }>;
  files: string[];
  applied: boolean;
}

/**
 * Download any table, edit it in Excel or Sheets, upload it back. Files left out stay as they are.
 * Every upload is checked against the data rules and previewed before it's published.
 */
export default function DataUpload({ onPublished }: { onPublished?: () => void }) {
  const { reload } = useBridge();
  const toast = useToast();
  const files = useRef<Record<string, File>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<null | "check" | "publish">(null);
  const [result, setResult] = useState<Result | null>(null);

  const upload = async (dryRun: boolean) => {
    const form = new FormData();
    for (const [k, f] of Object.entries(files.current)) form.set(k, f);
    setBusy(dryRun ? "check" : "publish");
    try {
      const r = await api<Result>(`/api/team/import${dryRun ? "?dryRun=1" : ""}`, { method: "POST", body: form });
      setResult(r);
      if (r.applied) {
        toast("Published. Students see the new data now.");
        files.current = {};
        setNames({});
        reload();
        onPublished?.();
      }
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(null);
  };

  return (
    <div className="dataupload">
      <div className="uploads">
        {TABLES.map((t) => (
          <div key={t.key} className={`upcard${names[t.key] ? " has" : ""}`}>
            <b>{t.label}</b>
            <span className="small muted">{t.hint}</span>
            <a className="small" href={`/api/team/export/${t.key}`}>
              Download current
            </a>
            <label className="btn ghost sm">
              {names[t.key] ? "Replace file" : "Upload CSV"}
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  files.current[t.key] = f;
                  setNames((n) => ({ ...n, [t.key]: f.name }));
                  setResult(null);
                  e.target.value = "";
                }}
              />
            </label>
            {names[t.key] && <span className="small fname">{names[t.key]}</span>}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn" disabled={!!busy || !Object.keys(names).length} onClick={() => upload(true)}>
          {busy === "check" ? "Checking…" : "Check changes"}
        </button>
        {result?.report.ok && !result.applied && (
          <button className="btn accent" disabled={!!busy} onClick={() => upload(false)}>
            {busy === "publish" ? "Publishing…" : "Publish"}
          </button>
        )}
        <span className="small muted">Files you don't upload stay as they are. Anyone who asked to be removed stays hidden.</span>
      </div>
      {result && (
        <div className={`callout${result.report.ok ? "" : " crit"}`}>
          {result.report.ok ? (
            <>
              <b>{result.applied ? "Published." : "Every check passed."}</b>{" "}
              {Object.entries(result.changes)
                .map(([t, c]) => `${t.replace("_", " ")}: ${c.added} new, ${c.kept} kept, ${c.removed} removed`)
                .join(" · ")}
              . {result.report.counts.shown_on_cards} people will show on cards.
            </>
          ) : (
            <>
              <b>Not published. Fix these first:</b>
              <ul>
                {result.report.errors.slice(0, 12).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </>
          )}
          {result.report.warnings.map((w) => (
            <div key={w} className="small muted">
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
