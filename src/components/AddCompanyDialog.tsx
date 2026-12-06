import { useState } from "react";
import { api, useBridge, useToast } from "../lib/store";
import { Dialog } from "./ui";

/** Add one company by hand. Funding figures need a source; a Greenhouse, Ashby or Lever careers link turns on live roles. */
export default function AddCompany({ onClose, onSaved, initialName = "" }: { onClose: () => void; onSaved: (id: string) => void; initialName?: string }) {
  const toast = useToast();
  const { reload } = useBridge();
  const [f, setF] = useState({ name: initialName, oneLiner: "", sector: "", stage: "", totalRaised: "", lastRoundSize: "", lastRoundDate: "", sourceUrl: "", careersUrl: "", linkedinUrl: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ id: string; jobBoard: string | null }>("/api/team/companies", { method: "POST", json: f });
      toast(r.jobBoard ? `${f.name} added. Pulling its roles from ${r.jobBoard} now.` : `${f.name} added. No supported job board found, so roles won't refresh for it.`);
      onSaved(r.id);
      setTimeout(reload, 4000);
      onClose();
    } catch (x) {
      toast((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog title="Add a company" onClose={onClose}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <label className="field">
          <span>Company name</span>
          <input className="input" value={f.name} onChange={set("name")} required />
        </label>
        <label className="field">
          <span>One-line description</span>
          <input className="input" value={f.oneLiner} onChange={set("oneLiner")} placeholder="AI platform for…" />
        </label>
        <div className="grid2" style={{ gap: 10 }}>
          <label className="field">
            <span>Sector</span>
            <input className="input" value={f.sector} onChange={set("sector")} placeholder="Fintech / AI" />
          </label>
          <label className="field">
            <span>Latest round</span>
            <input className="input" value={f.stage} onChange={set("stage")} placeholder="Series C" />
          </label>
          <label className="field">
            <span>Total raised ($M)</span>
            <input className="input" type="number" min={0} value={f.totalRaised} onChange={set("totalRaised")} />
          </label>
          <label className="field">
            <span>Latest round size ($M) and month</span>
            <span className="row" style={{ gap: 6 }}>
              <input className="input" type="number" min={0} value={f.lastRoundSize} onChange={set("lastRoundSize")} style={{ width: 90 }} />
              <input className="input" value={f.lastRoundDate} onChange={set("lastRoundDate")} placeholder="2026-11" style={{ width: 100 }} />
            </span>
          </label>
        </div>
        <label className="field">
          <span>Source for the funding figures</span>
          <input className="input" type="url" value={f.sourceUrl} onChange={set("sourceUrl")} placeholder="https://… (press release or article)" />
        </label>
        <label className="field">
          <span>Careers page</span>
          <input className="input" type="url" value={f.careersUrl} onChange={set("careersUrl")} placeholder="https://jobs.ashbyhq.com/…" />
        </label>
        <label className="field">
          <span>LinkedIn company page (optional)</span>
          <input className="input" type="url" value={f.linkedinUrl} onChange={set("linkedinUrl")} />
        </label>
        <p className="small muted">A Greenhouse, Ashby or Lever careers link turns on live roles. To add CBS people at this company, use Alumni and people in Update Bridge data.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn accent" disabled={busy || !f.name.trim()}>
            Add company
          </button>
        </div>
      </form>
    </Dialog>
  );
}
