import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, FileSpreadsheet, Upload } from "lucide-react";
import { useAnalyst } from "../context/AnalystContext";
import { readPreview } from "../lib/preview";
import type { Preview } from "../lib/preview";
import { PreviewTable } from "./DatasetDetails";
import { LoadingIcon, LoadingStatus } from "./LoadingIndicator";

// Whole-file aggregates for the leading four categories in public/Walmart.csv.
const sampleViews = {
  sales: {
    title: "Total sales by category",
    rows: [
      { category: "Chairs", value: 101781.36 },
      { category: "Phones", value: 98684.39 },
      { category: "Tables", value: 84754.60 },
      { category: "Storage", value: 70532.84 },
    ],
  },
  count: {
    title: "Records by category",
    rows: [
      { category: "Binders", value: 471 },
      { category: "Paper", value: 450 },
      { category: "Furnishings", value: 304 },
      { category: "Phones", value: 277 },
    ],
  },
} as const;

function SampleChart({ onSample, loading }: { onSample: () => void; loading: boolean }) {
  const [metric, setMetric] = useState<keyof typeof sampleViews>("sales");
  const { title, rows } = sampleViews[metric];

  return <aside className="sample-card" aria-label="Interactive sample analysis">
    <button type="button" className="btn-primary upload-cta" disabled={loading} onClick={onSample}>
      {loading ? <>Loading sample… <LoadingIcon /></> : <>Try sample data <ArrowUpRight size={16} aria-hidden="true" /></>}
    </button>
    <span role="status" className="sr-only">{loading ? "Loading sample data…" : ""}</span>
    <header className="sample-card-top">
      <span className="sample-icon"><FileSpreadsheet size={20} aria-hidden="true" /></span>
      <div><p>Walmart.csv</p><span>3,203 rows · 12 columns</span></div>
    </header>
    <div className="sample-controls" role="group" aria-label="Chart measure">
      <button type="button" aria-pressed={metric === "sales"} onClick={() => setMetric("sales")}>Total sales</button>
      <button type="button" aria-pressed={metric === "count"} onClick={() => setMetric("count")}>Record count</button>
    </div>
    <div aria-live="polite" className="sample-result">
      <h2>{title}</h2>
      <ul className="sample-bars" role="list" aria-label="Top four categories in the original CSV">
        {rows.map(({ category, value }) => <li key={category}>
          <div className="sample-bar-label"><span>{category}</span><span>{value.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span></div>
          <div className="sample-bar-track" aria-hidden="true"><span style={{ width: `${value / rows[0].value * 100}%` }} /></div>
        </li>)}
      </ul>
    </div>
    <footer className="sample-card-footer">
      <p>Top four categories</p>
    </footer>
  </aside>;
}

export function UploadSection({ onDone }: { onDone: () => void }) {
  const { state, start, retry } = useAnalyst();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewStatus, setPreviewStatus] = useState<"idle" | "reading" | "unavailable">("idle");
  const [error, setError] = useState("");
  const [sampleLoading, setSampleLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const selection = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const selectedHeading = useRef<HTMLHeadingElement>(null);
  const busy = state.phase === "uploading" || state.phase === "analyzing";
  const preparing = state.phase === "uploading" && state.progress === 100;
  const canRetry = !!state.upload && !state.analysis && !file && !busy;

  async function choose(selected: File) {
    setError("");
    if (!selected.name.endsWith(".csv") || !selected.size) {
      setError("Choose a non-empty file with a .csv extension.");
      return;
    }
    const id = ++selection.current;
    setFile(selected);
    setPreview(null);
    setPreviewStatus("reading");
    try {
      const next = await readPreview(selected);
      if (selection.current === id) {
        setPreview(next);
        setPreviewStatus("idle");
      }
    } catch {
      if (selection.current === id) setPreviewStatus("unavailable");
    }
  }

  async function sample() {
    const id = ++selection.current;
    setSampleLoading(true);
    setError("");
    try {
      const response = await fetch("/Walmart.csv");
      if (!response.ok) throw new Error("Sample unavailable");
      const data = await response.blob();
      if (selection.current === id) void choose(new File([data], "Walmart.csv", { type: "text/csv" }));
    } catch {
      if (selection.current === id) setError("Could not load the sample. Try again or choose your own CSV.");
    } finally {
      setSampleLoading(false);
    }
  }

  async function submit() {
    if (file) {
      if (previewStatus === "reading") return;
      const id = selection.current;
      const selected = file;
      const selectedPreview = preview;
      setFile(null);
      setPreview(null);
      const outcome = await start(selected, selectedPreview);
      if (selection.current !== id) return;
      if (outcome === "ready") onDone();
      if (outcome === "upload-error") { setFile(selected); setPreview(selectedPreview); }
    } else if (canRetry && await retry()) onDone();
  }

  useEffect(() => {
    if (file) selectedHeading.current?.focus();
  }, [file]);

  const sameFailedUpload = state.error && canRetry;
  return <div className="upload-workspace">
    <div className="upload-hero" data-compact={!!file || busy || canRetry}>
      <div className="upload-hero-copy">
        <div className="upload-intro">
          <h1 tabIndex={-1} id="page-heading">{state.upload ? "Open another CSV" : "Make sense of your CSV."}</h1>
          <p>Check what’s missing, see what changed during cleaning, and explore the data in charts or with a question.</p>
        </div>
        <div className="drop-area" data-dragging={dragging}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const selected = event.dataTransfer.files[0];
            if (selected) void choose(selected);
          }}>
          <span className="drop-icon"><Upload aria-hidden="true" size={21} /></span>
          <div className="upload-input-copy"><strong>Drop a CSV here</strong><p>Or browse your files</p></div>
          <div className="actions">
            <input ref={input} type="file" accept=".csv" hidden aria-label="Choose CSV" onChange={(event) => {
              const selected = event.target.files?.[0];
              event.target.value = "";
              if (selected) void choose(selected);
            }} />
            <button type="button" className="btn-primary" onClick={() => input.current?.click()}>Choose CSV <ArrowRight size={16} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      {!file && !busy && !canRetry && <SampleChart onSample={() => void sample()} loading={sampleLoading} />}
    </div>
    {!state.upload && !file && !busy && <section className="workflow-note" aria-labelledby="workflow-heading">
      <h2 id="workflow-heading">What happens after upload</h2>
      <p>Preview the original rows before you run the analysis. Analyst AI cleans a working copy, then lets you inspect the changes and download the result.</p>
    </section>}
    <div className="upload-details stack">
      {file && <div className="stack upload-file-panel">
        <div className="upload-file-header">
          <div className="selection">
            <FileSpreadsheet aria-hidden="true" />
            <div><h2 ref={selectedHeading} tabIndex={-1}>{file.name}</h2><p className="muted">{Math.ceil(file.size / 1024).toLocaleString()} KB</p></div>
            <button className="btn-secondary" onClick={() => { selection.current++; setFile(null); setPreview(null); setPreviewStatus("idle"); }}>Remove</button>
          </div>
          <button type="button" className="btn-primary upload-cta" disabled={previewStatus === "reading"} onClick={submit}>
            Analyze dataset <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
        {previewStatus === "reading" && <LoadingStatus label="Reading original preview…" />}
        {previewStatus === "unavailable" && <p role="status" className="muted">This file cannot be previewed. You can still upload it.</p>}
        {preview && <PreviewTable key={selection.current} preview={preview} />}
      </div>}
      {busy && <LoadingStatus
        label={state.phase === "analyzing" ? "Analyzing your dataset…" : preparing ? "Preparing your dataset…" : "Uploading your CSV…"}
        detail={state.name}
        progress={state.phase === "uploading" && !preparing ? state.progress ?? undefined : undefined}
      />}
      {(error || state.error) && <p role="alert" className="notice error">{error || state.error}</p>}
      {sameFailedUpload && <button className="btn-primary self-start" disabled={state.chatBusy} onClick={submit}>Retry analysis</button>}
    </div>
  </div>;
}
