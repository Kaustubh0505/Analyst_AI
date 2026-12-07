import { useState } from "react";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { useAnalyst } from "../context/AnalystContext";
import type { Preview } from "../lib/preview";

export function PreviewTable({ preview }: { preview: Preview | null }) {
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ index: number; ascending: boolean }>();
  const [expanded, setExpanded] = useState(false);
  if (!preview?.rows.length) return <p className="muted">No original rows are available to preview.</p>;
  const rows = preview.rows.map((cells, index) => ({ cells, index })).filter(({ cells }) =>
    cells.some((cell) => cell.toLocaleLowerCase().includes(filter.toLocaleLowerCase())));
  if (sort) rows.sort((a, b) => a.cells[sort.index].localeCompare(b.cells[sort.index], undefined, { numeric: true }) * (sort.ascending ? 1 : -1));
  const shown = expanded ? rows : rows.slice(0, 5);

  return <div className="stack">
    <div className="actions">
      <label className="field-label">Filter preview<input className="field-control" type="search" value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
      {(filter || sort) && <button className="btn-secondary" onClick={() => { setFilter(""); setSort(undefined); }}>Reset preview</button>}
    </div>
    <p className="muted" role="status">Showing {shown.length} of the first {preview.rows.length} original records{filter && ` · ${rows.length} matches`}. This preview leaves the analysis and downloads unchanged.</p>
    {shown.length > 0 && <div className="table-scroll" tabIndex={0} role="region" aria-label="Original CSV records">
      <table><thead><tr>{preview.columns.map((column, i) => <th key={i} scope="col" aria-sort={sort?.index === i ? sort.ascending ? "ascending" : "descending" : undefined}>
        <button className="table-sort" type="button" onClick={() => setSort({ index: i, ascending: sort?.index !== i || !sort.ascending })}>{column || `Column ${i + 1}`}{sort?.index === i && (sort.ascending ? " ↑" : " ↓")}</button>
      </th>)}</tr></thead>
      <tbody>{shown.map(({ cells, index }) => <tr key={index}>{cells.map((cell, i) => <td key={i}>{cell.trim() ? cell : <span className="muted">Blank</span>}</td>)}</tr>)}</tbody></table>
    </div>}
    {rows.length > 5 && <button className="btn-secondary self-start" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>{expanded ? "Show first five" : "Show all inspected rows"}</button>}
  </div>;
}

export function Columns() {
  const { state } = useAnalyst();
  const preview = state.preview;
  const columns = preview?.columns ?? state.upload?.columns ?? [];
  return <div className="stack">
    <p className="muted">{preview?.rows.length ? `Examples and type hints use the first ${preview.rows.length} original records.` : "Column names from the uploaded file."}</p>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Original columns">
      <table><thead><tr><th scope="col">Column</th><th scope="col">Example</th><th scope="col">Observed type</th></tr></thead>
      <tbody>{columns.map((column, i) => {
        const values = preview?.rows.map((row) => row[i]).filter((value) => value.trim()) ?? [];
        const numeric = values.length > 0 && values.every((value) => /^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value.trim()));
        const date = values.length > 0 && values.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value.trim()));
        return <tr key={i}><th scope="row">{column || `Column ${i + 1}`}</th><td>{values[0] ?? "—"}</td><td>{numeric ? "Looks numeric" : date ? "Looks like a date" : values.length ? "Text or mixed values" : "Unavailable"}</td></tr>;
      })}</tbody></table>
    </div>
    {state.analysis?.columns.length ? <details><summary>Column names after cleaning</summary><p>{state.analysis.columns.join(", ")}</p></details> : null}
  </div>;
}

export function CleaningSummary({ compact = false }: { compact?: boolean }) {
  const { state } = useAnalyst();
  const before = state.upload;
  const after = state.analysis?.shape;
  if (!before) return null;
  return <section className={compact ? "quality-card stack" : "stack"}>
    {compact && <><span className="quality-icon"><ShieldCheck size={19} aria-hidden="true" /></span><h2>What changed during cleaning?</h2></>}
    {after ? <>
      <dl className="comparison">
        <div><dt>Uploaded</dt><dd>{before.rows.toLocaleString()} rows · {before.columns.length} columns</dd></div>
        <div><dt>Analyzed after cleaning</dt><dd>{after.rows.toLocaleString()} rows · {after.cols} columns</dd></div>
      </dl>
      {before.rows >= after.rows && <p><strong>{(before.rows - after.rows).toLocaleString()}</strong> rows removed during cleaning.</p>}
    </> : <p className="muted">Cleaning results appear after analysis finishes.</p>}
    {compact && <Link className="text-action" to="?section=quality">Review data quality <ArrowRight size={15} aria-hidden="true" /></Link>}
    {!compact && <p className="muted">Cleaning standardizes column names and removes duplicates after normalizing values. It can also drop empty columns, convert selected fields, and fill missing values. Individual changes are unavailable.</p>}
  </section>;
}

export function DataQuality() {
  const { state } = useAnalyst();
  const preview = state.preview;
  const blanks = preview?.columns.map((_, i) => preview.rows.filter((row) => !row[i].trim()).length);
  return <div className="stack page-stack">
    <CleaningSummary />
    <section className="ruled stack">
      <h2>Blank cells in the original preview</h2>
      {preview?.rows.length && blanks ? <>
        <p>{blanks.reduce((sum, count) => sum + count, 0).toLocaleString()} blank cells in the first {preview.rows.length} rows across {preview.columns.length} columns.</p>
        <details><summary>Counts by column</summary>
          <ul>{preview.columns.map((column, i) => <li key={i}>{column || `Column ${i + 1}`}: {blanks[i]} of {preview.rows.length} rows</li>)}</ul>
        </details>
      </> : <p className="muted">Blank-cell counts are unavailable without an original-file preview.</p>}
    </section>
  </div>;
}
