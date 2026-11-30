/*
 * App state. Everything comes from the API (Cloudflare Worker + D1), so what a student
 * saves, sends or logs is stored securely on the server and shared counts are real.
 * Writes update the screen right away, then sync with the server.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type {
  Affiliation,
  Company,
  CompanyEngagement,
  Flag,
  FlagStatus,
  FlagTarget,
  Interaction,
  InteractionType,
  InterestEntry,
  Peer,
  Person,
  PipelineStage,
  Position,
  Profile,
  Role,
  Saved,
  User,
} from "../data/types";
import { PIPELINE_STAGES } from "../data/types";

export const COLUMBIA_EMAIL = /^[^\s@]+@([a-z0-9-]+\.)*columbia\.edu$/i;

export interface Db {
  companies: Company[];
  roles: Role[];
  people: Person[];
  positions: Position[];
  affiliations: Affiliation[];
  engagements: CompanyEngagement[];
  peers: Peer[];
  busy: Set<string>;
  companyReplies30: Record<string, number>;
  settings: { busyThreshold: number };
  rolesRefreshedAt: string | null;
}

interface DataResponse extends Omit<Db, "busy"> {
  me: User;
  isTeam: boolean;
  busyPersonIds: string[];
  profile: Profile | null;
  saved: Saved[];
  interactions: Interaction[];
  interest: InterestEntry[];
  flags: Flag[];
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(path, {
    credentials: "same-origin",
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...(rest.headers ?? {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const ct = res.headers.get("Content-Type") ?? "";
  const body = ct.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) throw new Error((body as { error?: string })?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const now = () => new Date().toISOString();
const rank = (s: PipelineStage) => PIPELINE_STAGES.indexOf(s);
const EMPTY_DB: Db = {
  companies: [], roles: [], people: [], positions: [], affiliations: [], engagements: [], peers: [], busy: new Set(), companyReplies30: {}, settings: { busyThreshold: 5 }, rolesRefreshedAt: null,
};

function useBridgeState() {
  const [status, setStatus] = useState<"loading" | "signed-out" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"dev" | "access">("access");
  const [user, setUser] = useState<User | null>(null);
  const [isTeam, setIsTeam] = useState(false);
  const [db, setDb] = useState<Db>(EMPTY_DB);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mySaved, setSaved] = useState<Saved[]>([]);
  const [myInteractions, setInteractions] = useState<Interaction[]>([]);
  const [interest, setInterest] = useState<InterestEntry[]>([]);
  const [myFlags, setFlags] = useState<Flag[]>([]);

  const load = useCallback(async () => {
    try {
      const s = await api<{ user: User | null; authMode: "dev" | "access"; isTeam?: boolean }>("/api/session");
      setAuthMode(s.authMode);
      if (!s.user) {
        setUser(null);
        setStatus("signed-out");
        return;
      }
      const d = await api<DataResponse>("/api/data");
      setUser(d.me);
      setIsTeam(d.isTeam);
      setDb({
        companies: d.companies, roles: d.roles, people: d.people, positions: d.positions, affiliations: d.affiliations, engagements: d.engagements ?? [], peers: d.peers,
        busy: new Set(d.busyPersonIds), companyReplies30: d.companyReplies30, settings: d.settings, rolesRefreshedAt: d.rolesRefreshedAt,
      });
      setProfile(d.profile);
      setSaved(d.saved);
      setInteractions(d.interactions);
      setInterest(d.interest);
      setFlags(d.flags);
      setStatus("ready");
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Runs a write; on failure shows the error and reloads the server's state. */
  const sync = useCallback(
    (p: Promise<unknown>) => {
      p.catch((e) => {
        setError((e as Error).message);
        load();
      });
    },
    [load]
  );

  /* ---------- Sign in (local development shows the code; production uses Cloudflare Access) ---------- */
  const requestCode = useCallback(async (email: string) => (await api<{ code: string }>("/api/dev/request-code", { method: "POST", json: { email } })).code, []);
  const verifyCode = useCallback(
    async (email: string, code: string) => {
      try {
        await api("/api/dev/verify", { method: "POST", json: { email, code } });
        await load();
        return true;
      } catch {
        return false;
      }
    },
    [load]
  );
  const signOut = useCallback(async () => {
    const r = await api<{ redirect?: string }>("/api/signout", { method: "POST" });
    if (r.redirect) window.location.href = r.redirect;
    else {
      setUser(null);
      setStatus("signed-out");
    }
  }, []);

  /* ---------- Set-up ---------- */
  const saveProfile = useCallback(
    async (names: { firstName: string; lastName: string }, p: Omit<Profile, "userId">) => {
      await api("/api/me", { method: "PUT", json: names });
      await api("/api/profile", { method: "PUT", json: p });
      setUser((u) => (u ? { ...u, ...names } : u));
      setProfile({ ...p, userId: user?.id ?? "" });
    },
    [user]
  );

  /* ---------- Pipeline ---------- */
  const savedFor = useCallback((companyId: string) => mySaved.find((s) => s.companyId === companyId) ?? null, [mySaved]);
  const toggleSave = useCallback(
    (companyId: string) => {
      setSaved((s) => (s.some((x) => x.companyId === companyId) ? s.filter((x) => x.companyId !== companyId) : [...s, { id: uid("sv"), companyId, stage: "Saved", dateSaved: now(), stageChanged: now() }]));
      sync(api("/api/saved", { method: "POST", json: { companyId } }));
    },
    [sync]
  );
  const setStage = useCallback(
    (companyId: string, stage: PipelineStage) => {
      setSaved((s) =>
        s.some((x) => x.companyId === companyId)
          ? s.map((x) => (x.companyId === companyId ? { ...x, stage, stageChanged: now() } : x))
          : [...s, { id: uid("sv"), companyId, stage, dateSaved: now(), stageChanged: now() }]
      );
      sync(api(`/api/saved/${encodeURIComponent(companyId)}`, { method: "PUT", json: { stage } }));
    },
    [sync]
  );

  /** Log an outreach step. Saves the company if needed and moves its stage forward, never back. */
  const logInteraction = useCallback(
    (i: { personId: string; companyId: string; type: InteractionType; via: Interaction["capturedVia"]; date?: string; followUpDue?: string | null; note?: string }) => {
      if (!user) return "";
      const id = uid("int");
      const date = i.date ? new Date(i.date + "T" + new Date().toTimeString().slice(0, 8)).toISOString() : now();
      const target: PipelineStage = i.type === "Message sent" || i.type === "Follow-up" ? "Reached out" : i.type === "Reply" ? "In conversation" : "Coffee chat";
      const interaction: Interaction = { id, userId: user.id, personId: i.personId, companyId: i.companyId, type: i.type, capturedVia: i.via, date, followUpDue: i.followUpDue ?? null, note: i.note ?? "" };
      setInteractions((xs) => [interaction, ...xs]);
      const current = mySaved.find((x) => x.companyId === i.companyId);
      const advance = !current || (rank(target) > rank(current.stage) && current.stage !== "Applied");
      if (advance) setStage(i.companyId, target);
      sync(
        api<{ id: string }>("/api/interactions", {
          method: "POST",
          json: { personId: i.personId, companyId: i.companyId, type: i.type, capturedVia: i.via, date, followUpDue: i.followUpDue ?? null, note: i.note ?? "" },
        }).then((r) => setInteractions((xs) => xs.map((x) => (x.id === id ? { ...x, id: r.id } : x))))
      );
      return id;
    },
    [user, mySaved, setStage, sync]
  );
  const updateInteraction = useCallback(
    (id: string, patch: Partial<Pick<Interaction, "followUpDue" | "note">>) => {
      setInteractions((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      sync(api(`/api/interactions/${encodeURIComponent(id)}`, { method: "PUT", json: patch }));
    },
    [sync]
  );
  const deleteInteraction = useCallback(
    (id: string) => {
      setInteractions((xs) => xs.filter((x) => x.id !== id));
      sync(api(`/api/interactions/${encodeURIComponent(id)}`, { method: "DELETE" }));
    },
    [sync]
  );

  /* ---------- Interest list ---------- */
  const myInterest = useCallback((companyId: string) => interest.find((e) => e.companyId === companyId && !e.removed) ?? null, [interest]);
  const joinInterest = useCallback(
    async (companyId: string, resume: File | null) => {
      const form = new FormData();
      form.set("companyId", companyId);
      form.set("consent", "true");
      if (resume) form.set("resume", resume);
      await api("/api/interest", { method: "POST", body: form });
      setInterest((xs) => [
        ...xs.map((x) => (x.companyId === companyId && !x.removed ? { ...x, removed: now() } : x)),
        { id: uid("il"), companyId, resumeName: resume?.name ?? "", resumeSize: resume?.size ?? 0, consentToShare: true, joined: now(), removed: null },
      ]);
    },
    []
  );
  const leaveInterest = useCallback(
    (companyId: string) => {
      setInterest((xs) => xs.map((x) => (x.companyId === companyId && !x.removed ? { ...x, removed: now() } : x)));
      sync(api(`/api/interest/${encodeURIComponent(companyId)}`, { method: "DELETE" }));
    },
    [sync]
  );

  /* ---------- Flags ---------- */
  const addFlag = useCallback(
    (f: { targetType: FlagTarget; targetId: string; field: string; note: string }) => {
      setFlags((xs) => [...xs, { id: uid("fl"), userId: user?.id ?? "", ...f, status: "Open", created: now(), resolved: null }]);
      sync(api("/api/flags", { method: "POST", json: f }));
    },
    [user, sync]
  );
  const setFlagStatus = useCallback((id: string, status: FlagStatus) => api(`/api/team/flags/${encodeURIComponent(id)}`, { method: "PUT", json: { status } }), []);

  /* ---------- Funnel events ---------- */
  const recordEvent = useCallback((type: "draft_opened" | "draft_copied", personId: string) => sync(api("/api/events", { method: "POST", json: { type, personId } })), [sync]);

  const value = useMemo(
    () => ({
      status, error, authMode, user, isTeam, profile, db, reload: load, clearError: () => setError(null),
      requestCode, verifyCode, signOut, saveProfile,
      mySaved, savedFor, toggleSave, setStage, logInteraction, updateInteraction, deleteInteraction,
      myInterest, joinInterest, leaveInterest, addFlag, setFlagStatus, recordEvent, myFlags, myInteractions,
    }),
    [status, error, authMode, user, isTeam, profile, db, load, requestCode, verifyCode, signOut, saveProfile, mySaved, savedFor, toggleSave, setStage, logInteraction, updateInteraction, deleteInteraction, myInterest, joinInterest, leaveInterest, addFlag, setFlagStatus, recordEvent, myFlags, myInteractions]
  );
  return value;
}

export type Bridge = ReturnType<typeof useBridgeState>;
const Ctx = createContext<Bridge | null>(null);

export function BridgeProvider({ children }: { children: ReactNode }) {
  const value = useBridgeState();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBridge() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBridge must be used inside BridgeProvider");
  return v;
}

/* ---------- Toasts ---------- */
const ToastCtx = createContext<(msg: string) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2600);
    return () => clearTimeout(t);
  }, [msg, key]);
  const show = useCallback((m: string) => {
    setMsg(m);
    setKey((k) => k + 1);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className={`toast${msg ? " on" : ""}`} role="status" aria-live="polite">
        {msg}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
