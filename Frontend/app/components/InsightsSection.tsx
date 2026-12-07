import { Link } from "react-router";
import { ArrowUpRight, ChartNoAxesColumnIncreasing, MessageSquare, Sparkles } from "lucide-react";
import { useAnalyst } from "../context/AnalystContext";
import { leadFigure } from "../lib/figures";
import { renderMarkdown } from "../lib/renderMarkdown";
import { CleaningSummary } from "./DatasetDetails";
import { Figure } from "./Figure";

export function InsightsSection() {
  const { state, retry } = useAnalyst();
  const analysis = state.analysis;
  const figure = leadFigure(analysis?.figures ?? []);
  const findings = analysis?.insights ?? [];
  const busy = state.phase === "analyzing" || state.chatBusy;

  function finding(text: string) {
    return <article key={text} className="finding"><span className="finding-icon"><Sparkles size={15} aria-hidden="true" /></span><p>{renderMarkdown(text.replace(/^\d+[.)-]\s*/, ""))}</p></article>;
  }

  return <div className="stack page-stack">
    {state.phase === "analyzing" && <p role="status" className="notice">Analyzing your dataset…</p>}
    {state.error && <div className="stack"><p className="notice error" role="alert">{state.error}</p>
      <button className="btn-secondary self-start" disabled={busy} onClick={() => void retry()}>Retry analysis</button></div>}
    <div className="overview-grid">
      {figure ? <Figure key={`${state.run}-${figure.id}`} figure={figure} lead /> :
        <div className="data-figure stack"><h2>Explore what’s in the file</h2>
          <p className="muted">{analysis ? "The analysis returned no chart suitable for the overview." : "Use the original file preview while results are pending."}</p>
          <Link className="btn-secondary self-start" to="?section=explore&view=columns">Explore columns</Link></div>}
      <aside className="overview-side stack">
        <CleaningSummary compact />
        <div className="overview-destinations">
          <Link to="?section=explore"><ChartNoAxesColumnIncreasing size={18} aria-hidden="true" /><span>Explore charts</span><ArrowUpRight size={15} aria-hidden="true" /></Link>
          <Link to="?section=ask"><MessageSquare size={18} aria-hidden="true" /><span>Ask a question</span><ArrowUpRight size={15} aria-hidden="true" /></Link>
        </div>
      </aside>
    </div>
    <section className="findings-panel stack">
      <div className="findings-heading"><h2>AI findings</h2><span className="muted">Generated from the analysis</span></div>
      {analysis?.insightError && <p className="muted">Some AI findings are temporarily unavailable.</p>}
      {findings.slice(0, 3).map(finding)}
      {!findings.length && !analysis?.insightError && <p className="muted">There are no AI findings to show yet.</p>}
      {findings.length > 3 && <details><summary>See all findings</summary><div className="stack">{findings.slice(3).map(finding)}</div></details>}
    </section>
  </div>;
}
