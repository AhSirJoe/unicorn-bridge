import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBridge, useToast } from "../lib/store";
import { Dialog } from "./ui";
import { Icon } from "./icons";

/** Requirement 10: join a company's CBS interest list with a resume. Any student can join, with no screening. */
export default function InterestDialog({ companyId, onClose }: { companyId: string; onClose: () => void }) {
  const { db, user, joinInterest } = useBridge();
  const onFile = user?.resumeName ?? null;
  // Default to the resume kept from set-up; the student can switch to a version tailored for this company.
  const [source, setSource] = useState<"stored" | "upload">(onFile ? "stored" : "upload");
  const toast = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const company = db.companies.find((c) => c.id === companyId)!;
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((source === "upload" && !file) || !consent) return;
    setBusy(true);
    try {
      await joinInterest(companyId, source === "upload" ? file : null, source === "stored");
      onClose();
      nav(`/companies/${companyId}/interest`);
    } catch (err) {
      toast((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Join the CBS interest list for ${company.name}`} onClose={onClose}>
      <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <p className="muted small">
          CBS can share this list with {company.name} as one package, instead of dozens of cold emails. Every student who joins is on the list. CBS does not screen or rank it.
        </p>
        <fieldset className="rchoice">
          <legend className="small" style={{ fontWeight: 600 }}>
            Which resume should CBS share?
          </legend>
          {onFile && (
            <label className={`ropt${source === "stored" ? " on" : ""}`}>
              <input type="radio" name="resume-src" checked={source === "stored"} onChange={() => setSource("stored")} />
              <span className="ropt-ico">{Icon.check()}</span>
              <span className="ropt-txt">
                <b>Use my resume on file</b>
                <span className="small muted">
                  {onFile}
                  {user?.resumeSize ? ` · ${Math.round(user.resumeSize / 1024)} KB` : ""} · from your set-up
                </span>
              </span>
            </label>
          )}
          <label className={`ropt${source === "upload" ? " on" : ""}`}>
            <input type="radio" name="resume-src" checked={source === "upload"} onChange={() => setSource("upload")} />
            <span className="ropt-ico">↑</span>
            <span className="ropt-txt">
              <b>{onFile ? "Upload a version for " + company.name : "Upload your resume"}</b>
              <span className="small muted">
                {file ? `${file.name} · ${Math.round(file.size / 1024)} KB` : "PDF or Word, up to 5 MB"}
              </span>
            </span>
            {source === "upload" && (
              <button type="button" className="btn ghost sm" onClick={() => input.current?.click()}>
                {file ? "Change file" : "Choose file"}
              </button>
            )}
          </label>
          <input
            ref={input}
            type="file"
            accept=".pdf,.doc,.docx,application/pdf"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setFile(f);
                setSource("upload");
              }
            }}
          />
        </fieldset>
        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>
            CBS may share my resume with {company.name}. <span className="muted">This resume is the only student data that can reach an employer.</span>
          </span>
        </label>
        <p className="small muted">Stored privately. Only the Bridge team can open it, and only to share it with {company.name}.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn accent" disabled={(source === "upload" && !file) || !consent || busy}>
            {busy ? "Uploading…" : "Add me to the list"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
