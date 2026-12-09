import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router";
import { ChartNoAxesCombined, ChevronRight, FileChartColumn, FileSpreadsheet, LayoutDashboard, MessageSquare, ShieldCheck, Upload } from "lucide-react";
import type { Route } from "./+types/home";
import { UploadSection } from "../components/UploadSection";
import { InsightsSection } from "../components/InsightsSection";
import { DataQuality } from "../components/DatasetDetails";
import { ChartsSection } from "../components/ChartsSection";
import { QuerySection } from "../components/QuerySection";
import { ReportSection } from "../components/ReportSection";
import { LoadingStatus } from "../components/LoadingIndicator";
import { DownloadDatasetButton } from "../components/DownloadDatasetButton";
import { useAnalyst } from "../context/AnalystContext";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Analyst AI · Dataset workspace" },
    { name: "description", content: "Explore a CSV, review data quality, and understand the findings." }];
}

const sections = {
  overview: { label: "Overview", icon: LayoutDashboard },
  charts: { label: "Charts", icon: ChartNoAxesCombined },
  explore: { label: "Explore", icon: ChartNoAxesCombined },
  quality: { label: "Data quality", icon: ShieldCheck },
  ask: { label: "Ask", icon: MessageSquare },
  report: { label: "Report", icon: FileChartColumn },
  upload: { label: "Open another CSV", icon: Upload },
} as const;
type Section = keyof typeof sections;

function sectionId(value: string | null): Section {
  return value && Object.hasOwn(sections, value) ? value as Section : "overview";
}

export default function Home() {
  const [params, setParams] = useSearchParams();
  const { state } = useAnalyst();
  const session = state.upload?.session_id;
  const requested = params.get("section");
  const section = session ? (requested === "explore" && params.get("view") === "charts" ? "charts" : sectionId(requested)) : "upload";
  const requestedView = params.get("view");
  const view = requestedView === "columns" || requestedView === "preview" ? requestedView : "columns";
  const locationKey = params.toString();
  const locationRef = useRef(locationKey);
  locationRef.current = locationKey;
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef("");
  const current = `${section}/${section === "explore" ? view : ""}`;
  const noSessionMessage = !session && requested && requested !== "upload";
  const dimensions = state.analysis?.shape ?? (state.upload ? { rows: state.upload.rows, cols: state.upload.columns.length } : null);

  useEffect(() => {
    if (session && requested === "explore" && requestedView === "charts") setParams({ section: "charts" }, { replace: true });
  }, [session, requested, requestedView, setParams]);

  useEffect(() => {
    if (previous.current && previous.current !== current) {
      (heading.current ?? document.getElementById("page-heading"))?.focus();
    }
    previous.current = current;
  }, [current]);

  const home = session ? "?section=overview" : "/";
  const exportReady = session && (state.analysis || state.changed);

  return <div className="workspace" data-workspace={session ? "dataset" : "start"}>
    <a className="skip-link" href="#main-content">Skip to content</a>
    {session && <aside className="workspace-sidebar">
      <Link to={home} className="wordmark"><span className="brand-mark"><ChartNoAxesCombined size={20} aria-hidden="true" /></span>Analyst AI</Link>
      <div className="sidebar-dataset"><FileSpreadsheet size={16} aria-hidden="true" /><span>{state.name}</span></div>
      <nav className="desktop-nav" aria-label="Dataset sections">
        {Object.entries(sections).map(([id, { label, icon: Icon }]) => <Link key={id} to={`?section=${id}`} aria-current={section === id ? "page" : undefined}>
          <Icon size={18} aria-hidden="true" />{label}
        </Link>)}
      </nav>
    </aside>}
    <header className="workspace-header">
      <div className="workspace-bar">
        <Link to={home} className="wordmark"><span className="brand-mark"><ChartNoAxesCombined size={20} aria-hidden="true" /></span>Analyst AI</Link>
        {session && <div className="breadcrumb"><span>Dataset workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>{sections[section].label}</strong></div>}
        {exportReady && <DownloadDatasetButton key={session} session={session} />}
      </div>
      {session && <div className="workspace-nav">
        <label className="mobile-nav field-label">Dataset section
          <select className="field-control" value={section} onChange={(event) => setParams({ section: event.target.value })}>
            {Object.entries(sections).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>}
    </header>
    <main id="main-content" tabIndex={-1} className="workspace-main">
      {noSessionMessage && state.phase !== "uploading" && <p className="notice">Open a CSV to use this section.</p>}
      <div hidden={section !== "upload" && state.phase !== "uploading"}>
        <UploadSection onDone={() => { if (locationRef.current === locationKey) setParams({ section: "overview" }, { replace: !session }); }} />
      </div>
      {session && section !== "upload" && <>
        <header className={section === "overview" ? "dataset-heading overview-header" : "dataset-heading stack"}>
          <div className="dataset-heading-copy stack">
            {section === "overview" ? <p className="overview-label"><FileSpreadsheet size={15} aria-hidden="true" /> Dataset overview</p> :
              <p className="muted dataset-filename">{state.name}</p>}
            <h1 ref={heading} id="page-heading" tabIndex={-1}>{section === "overview" ? state.name : sections[section].label}</h1>
            {dimensions && <p className="muted dataset-meta">{state.analysis?.shape ? "Analyzed after cleaning" : "Original upload"}
              {section !== "overview" && ` · ${dimensions.rows.toLocaleString()} rows · ${dimensions.cols.toLocaleString()} columns`}</p>}
          </div>
          {section === "overview" && dimensions && <dl className="dataset-metrics">
            <div><dt>Rows</dt><dd>{dimensions.rows.toLocaleString()}</dd></div>
            <div><dt>Columns</dt><dd>{dimensions.cols.toLocaleString()}</dd></div>
          </dl>}
        </header>
        {state.phase === "analyzing" && <LoadingStatus className="workspace-loading" label="Analyzing your dataset…" detail="Cleaning the data and preparing results." />}
        {state.changed && <p className="notice working-copy-note">The working copy has been edited. Charts and report describe the analyzed upload. Download the current CSV and open it as a new dataset to analyze the edits.</p>}
        {section === "overview" && <InsightsSection />}
        {section === "charts" && <ChartsSection view="charts" />}
        {section === "explore" && <ChartsSection view={view} />}
        {section === "quality" && <DataQuality />}
      </>}
      {session && <div hidden={section !== "ask"}><QuerySection key={session} active={section === "ask"} /></div>}
      {session && <div hidden={section !== "report"}><ReportSection key={`${session}/${state.run}`} active={section === "report"} /></div>}
    </main>
  </div>;
}
