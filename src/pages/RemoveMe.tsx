import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/store";
import { BridgeMark } from "../components/ui";

/**
 * Public opt-out (BRD Section 5): anyone listed can ask to be removed without signing in.
 * A matching person is hidden right away; the team confirms every request within 48 hours.
 */
export default function RemoveMe() {
  const [name, setName] = useState("");
  const [linkedinUrl, setLinkedin] = useState("");
  const [contactEmail, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [done, setDone] = useState<null | boolean>(null);
  const [err, setErr] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      const r = await api<{ hidden: boolean }>("/api/removal", { method: "POST", json: { name, linkedinUrl, contactEmail, note } });
      setDone(r.hidden);
    } catch (x) {
      setErr((x as Error).message);
    }
  };

  return (
    <div className="removeme">
      <div className="panel" style={{ maxWidth: 560, margin: "48px auto", padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
        <Link to="/" className="brand" style={{ display: "flex", gap: 10, alignItems: "center", textDecoration: "none", color: "var(--ink)" }}>
          <BridgeMark /> <b>Project Bridge</b>
        </Link>
        {done === null ? (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h1 style={{ fontSize: 26 }}>Ask to be removed</h1>
            <p className="muted">
              Project Bridge is a Columbia Business School student project that helps CBS students find people at New York startups. It lists public professional information only: name,
              title and a public profile link. If you'd rather not appear, tell us here. You'll be hidden everywhere within 48 hours.
            </p>
            <label className="field">
              <span>Your name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label className="field">
              <span>Your LinkedIn profile URL (helps us find you)</span>
              <input className="input" value={linkedinUrl} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://www.linkedin.com/in/…" />
            </label>
            <label className="field">
              <span>Email to confirm (optional)</span>
              <input className="input" type="email" value={contactEmail} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span>Anything else (optional)</span>
              <textarea className="textarea" style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            {err && <div className="callout crit small">{err}</div>}
            <button className="btn accent" type="submit">
              Remove me from Bridge
            </button>
          </form>
        ) : (
          <>
            <h1 style={{ fontSize: 26 }}>Request received</h1>
            <p>{done ? "We found your listing and hid it right away. The team will confirm within 48 hours." : "Thanks. The team will find your listing and hide it within 48 hours."}</p>
          </>
        )}
      </div>
    </div>
  );
}
