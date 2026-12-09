import { useEffect, useState } from "react";
import { Clipboard, Download, Printer, Share2 } from "lucide-react";
import { useAnalyst } from "../context/AnalystContext";
import { errorMessage, fetchReport } from "../lib/api";
import { downloadText } from "../lib/download";
import { leadFigure } from "../lib/figures";
import { renderMarkdown } from "../lib/renderMarkdown";
import { Figure } from "./Figure";
import { LoadingIcon, LoadingStatus } from "./LoadingIndicator";

function reportSections(text: string) {
  const sections: { title?: string; body: string[] }[] = [{ body: [] }];
  for (const line of text.split(/\r?\n/)) {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/) ??
      line.match(/^\s*\d+[.)]\s*\*\*([^*]+)\*\*\s*:?\s*$/) ??
      line.match(/^\s*\d+[.)]\s*((?:Executive Summary|Data Quality(?: (?:Summary|Assessment))?|Key Findings|Visualization Highlights|Strategic Recommendations|Conclusion))\s*:?\s*$/i);
    if (heading) sections.push({ title: heading[1].replace(/^\*\*|\*\*$/g, "").trim(), body: [] });
    else sections.at(-1)!.body.push(line);
  }
  return sections.filter((section) => section.title || section.body.some((line) => line.trim()));
}

export function ReportSection({ active }: { active: boolean }) {
  const { state } = useAnalyst();
  const [report, setReport] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [sharing, setSharing] = useState<"share" | "copy" | null>(null);
  const session = state.upload!.session_id;
  const ready = state.phase === "ready";

  useEffect(() => {
    if (!active || !ready || report) return;
    const controller = new AbortController();
    setError("");
    fetchReport(session, controller.signal).then(({ report: text }) => {
      if (controller.signal.aborted) return;
      if (typeof text !== "string" || !text.trim() || /^Error generating report:/i.test(text.trim())) {
        setError("Report text is unavailable for this analysis. Analyze the original again to request a new report.");
      } else setReport(text);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(errorMessage(failure, "Could not retrieve the report. Try again."));
    });
    return () => controller.abort();
  }, [active, ready, session, attempt, report]);

  async function share(copyOnly = false) {
    if (sharing) return;
    setFeedback("");
    setSharing(copyOnly ? "copy" : "share");
    try {
      if (!copyOnly && navigator.share) await navigator.share({ title: `Analyst AI report · ${state.name}`, text: report });
      else {
        await navigator.clipboard.writeText(report);
        setFeedback("Report copied.");
      }
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === "AbortError")) setFeedback("Could not share or copy this report. You can download the text instead.");
    } finally {
      setSharing(null);
    }
  }

  if (state.phase === "analyzing") return null;
  if (!state.analysis) return <p className="muted">The report is available after analysis finishes.</p>;
  if (error) return <div className="stack"><p className="notice error" role="alert">{error}</p>
    <button className="btn-secondary self-start" onClick={() => setAttempt(attempt + 1)}>Retry report</button></div>;
  if (!report) return <LoadingStatus label="Loading report…" />;

  const figure = leadFigure(state.analysis.figures);
  return <div className="stack page-stack">
    <div className="actions report-tools">
      <button className="btn-primary" onClick={() => downloadText(report, "analyst_report.txt")}><Download size={16} aria-hidden="true" /> Download report text</button>
      <button className="btn-secondary" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print</button>
      <button className="btn-secondary" disabled={sharing !== null} onClick={() => void share()}>
        {sharing === "share" ? <><LoadingIcon /> Sharing…</> : <><Share2 size={16} aria-hidden="true" /> Share</>}
      </button>
      <button className="btn-secondary" disabled={sharing !== null} onClick={() => void share(true)}>
        {sharing === "copy" ? <><LoadingIcon /> Copying…</> : <><Clipboard size={16} aria-hidden="true" /> Copy text</>}
      </button>
    </div>
    {feedback && <p role="status">{feedback}</p>}
    <article className="report-document stack">
      <header><h2>{state.name}</h2><p className="muted">Report on the analyzed upload · AI-generated text</p></header>
      {reportSections(report).map((section, i) => <section className="report-section stack" key={i}>
        {section.title && <h3>{section.title}</h3>}
        {section.body.some((line) => line.trim()) && <p className="report-text">{renderMarkdown(section.body.join("\n").trim())}</p>}
      </section>)}
      {figure && <section className="ruled stack"><h2>Figure from this analysis</h2><Figure figure={figure} /></section>}
    </article>
  </div>;
}
