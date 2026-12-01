import { useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useBridge } from "./lib/store";
import { REMOVE_URL } from "./lib/compute";
import { BridgeMark } from "./components/ui";
import { Icon } from "./components/icons";
import PersonDrawer from "./components/PersonDrawer";
import SignIn from "./pages/SignIn";
import Setup from "./pages/Setup";
import Directory from "./pages/Directory";
import CompanyPage from "./pages/CompanyPage";
import InterestConfirm from "./pages/InterestConfirm";
import NetworkMap from "./pages/NetworkMap";
import Pipeline from "./pages/Pipeline";
import TeamOps from "./pages/TeamOps";
import CmcTotals from "./pages/CmcTotals";
import HowWeCount from "./pages/HowWeCount";
import RemoveMe from "./pages/RemoveMe";

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/remove" element={<RemoveMe />} />
      <Route element={<RequireUser />}>
        <Route path="/setup" element={<Setup />} />
        <Route element={<Shell />}>
          <Route path="/" element={<Navigate to="/map" replace />} />
          <Route path="/for-you" element={<Navigate to="/map" replace />} />
          <Route path="/companies" element={<Directory />} />
          <Route path="/companies/:id" element={<CompanyPage />} />
          <Route path="/companies/:id/interest" element={<InterestConfirm />} />
          <Route path="/map" element={<NetworkMap />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/team" element={<TeamOps />} />
          <Route path="/cmc" element={<CmcTotals />} />
          <Route path="/how" element={<HowWeCount />} />
          <Route path="*" element={<Navigate to="/map" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}

/** Screen 0 gate: CBS email sign-in. Screen 1 gate: set-up shows once, when no Profile exists. */
function RequireUser() {
  const { user, profile, status, error, reload } = useBridge();
  const { pathname } = useLocation();
  if (status === "loading") return <div className="loading" role="status">Loading Bridge…</div>;
  if (status === "error")
    return (
      <div className="loading">
        <p>{error ?? "Bridge couldn't load."}</p>
        <button className="btn" onClick={reload}>Try again</button>
      </div>
    );
  if (!user) return <Navigate to="/signin" replace />;
  if (!profile && pathname !== "/setup") return <Navigate to="/setup" replace />;
  return <Outlet />;
}

function Shell() {
  const { user, isTeam, mySaved, signOut, error, clearError } = useBridge();
  const [params] = useSearchParams();
  const personId = params.get("person");
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", h);
    return () => window.removeEventListener("mousedown", h);
  }, [open]);

  const name = [user!.firstName, user!.lastName].filter(Boolean).join(" ") || user!.email;
  const ini = (user!.firstName?.[0] ?? user!.email[0]).toUpperCase() + (user!.lastName?.[0] ?? "").toUpperCase();

  return (
    <>
      <div className="bar">
        <div className="wrap">
          <Link to="/map" className="brand" aria-label="Unicorn Bridge home">
            <BridgeMark />
            <b>Unicorn Bridge</b>
          </Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/map">{Icon.map()}Network map</NavLink>
            <NavLink to="/companies">{Icon.building()}Companies</NavLink>
            <NavLink to="/pipeline">
              {Icon.pipeline()}My pipeline{mySaved.length > 0 && <span className="count">{mySaved.length}</span>}
            </NavLink>
          </nav>
          <span className="spacer" />
          {/* The CMC's own space: set apart beside the account menu. */}
          <NavLink to="/cmc" className="navcmc" title="Career Management Center view (admin)">
            {Icon.shield()}CMC
          </NavLink>
          <div className="menu" ref={menuRef}>
            <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
              <span className="avatar me">{ini}</span>
              <span className="small" style={{ fontWeight: 500 }}>{user!.firstName || "You"}</span>
            </button>
            {open && (
              <div className="pop" role="menu" onClick={() => setOpen(false)}>
                <div className="who">
                  <div style={{ fontWeight: 600 }}>{name}</div>
                  <div className="small muted">{user!.email}</div>
                </div>
                <Link to="/setup" role="menuitem">Edit my set-up</Link>
                <button role="menuitem" onClick={() => { signOut().then(() => nav("/signin")); }}>Sign out</button>
                {isTeam && (
                  <>
                    <hr />
                    <div className="label">Bridge team</div>
                    <Link to="/team" role="menuitem">Product team view</Link>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <main>
        <div className="wrap">
          <Outlet />
        </div>
      </main>

      <footer className="foot">
        <div className="wrap">
          <span>Unicorn Bridge · CBS Prompt to Product, Team 12</span>
          <span>Public professional information only. Every fact shows its source and date.</span>
          <span style={{ flex: 1 }} />
          <Link to="/how">How Bridge counts</Link>
          <a href={REMOVE_URL}>Listed here? Ask to be removed</a>
          {isTeam && <Link to="/team">Product team view</Link>}
        </div>
      </footer>

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/map">{Icon.map()}Network</NavLink>
        <NavLink to="/companies">{Icon.building()}Companies</NavLink>
        <NavLink to="/pipeline">{Icon.pipeline()}Pipeline</NavLink>
        <NavLink to="/cmc">{Icon.shield()}CMC</NavLink>
      </nav>

      {personId && <PersonDrawer personId={personId} />}
      {error && (
        <div className="errbar" role="alert">
          {error} <button className="linkbtn" onClick={clearError}>Dismiss</button>
        </div>
      )}
    </>
  );
}
