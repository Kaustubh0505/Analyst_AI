import { Link } from "react-router";
import { useAnalyst } from "../context/AnalystContext";
import { Columns, PreviewTable } from "./DatasetDetails";
import { Figure } from "./Figure";
import { LoadingIcon } from "./LoadingIndicator";

const views = [["columns", "Columns"], ["preview", "Original preview"]] as const;

export function ChartsSection({ view }: { view: string }) {
  const { state, retry } = useAnalyst();
  const busy = state.phase === "analyzing" || state.chatBusy;
  return <div className="stack page-stack">
    {view !== "charts" && <nav className="subnav" aria-label="Explore views">
      {views.map(([id, label]) => <Link key={id} to={`?section=explore&view=${id}`} aria-current={view === id ? "page" : undefined}>{label}</Link>)}
    </nav>}
    {view === "columns" ? <><Columns />{state.analysis?.matrix && <details><summary>Correlation details</summary><Figure figure={state.analysis.matrix} /></details>}</> : view === "preview" ? <PreviewTable preview={state.preview} /> : <>
      <div className="actions">
        <button className="btn-secondary" disabled={busy} onClick={() => void retry()}>
          {state.phase === "analyzing" ? <><LoadingIcon /> Analyzing…</> : state.analysis ? "Analyze original again" : "Retry analysis"}
        </button>
      </div>
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
      {state.analysis && state.analysis.figures.length < 6 && <p className="muted">This dataset supports {state.analysis.figures.length} suitable charts.</p>}
      {state.analysis?.figures.length ? <div className="chart-grid">
        {state.analysis.figures.map((figure) => <Figure key={`${state.run}-${figure.id}`} figure={figure} explore />)}
      </div> : state.phase !== "analyzing" && <p className="muted">No charts are available. You can still explore the columns or preview.</p>}
    </>}
  </div>;
}
