import { lazy, Suspense, useId, useState } from "react";
import { Download } from "lucide-react";
import { downloadRows } from "../lib/download";
import { displayNumber, fieldLabel, quantile } from "../lib/figures";
import type { Figure as FigureModel } from "../lib/figures";
import { LoadingStatus } from "./LoadingIndicator";

const FigurePlot = lazy(() => import("./FigurePlot"));

function Matrix({ figure }: { figure: FigureModel }) {
  const matrix = figure.matrix!;
  return <div className="table-scroll matrix" tabIndex={0} role="region" aria-label="Correlation coefficients">
    <table><caption>Correlation from −1 (opposite) to +1 (same direction)</caption>
      <thead><tr><th scope="col">Field</th>{matrix.fields.map((field) => <th key={field} scope="col">{fieldLabel(field)}</th>)}</tr></thead>
      <tbody>{matrix.values.map((row, i) => <tr key={matrix.fields[i]}>
        <th scope="row">{fieldLabel(matrix.fields[i])}</th>
        {row.map((r, j) => <td key={matrix.fields[j]} style={r === null ? undefined : {
          background: `color-mix(in srgb, ${r < 0 ? "var(--color-main)" : "var(--color-brand)"} ${Math.abs(r) * 20}%, var(--color-surface))`,
        }}>{r === null ? "Unavailable" : r > 0 ? `+${r.toFixed(2)}` : r.toFixed(2)}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function Values({ figure }: { figure: FigureModel }) {
  const [limit, setLimit] = useState(25);
  const [sort, setSort] = useState<"original" | "lowest" | "highest">("original");
  const fallback = figure.kind === "table";
  const columns = fallback ? [...new Set(figure.source.flatMap(Object.keys))] : [
    figure.kind === "histogram" ? `${figure.x} range` : figure.x, figure.y,
  ];
  const points = sort === "original" ? figure.points : [...figure.points].sort((a, b) => {
    if (a.y === null) return b.y === null ? 0 : 1;
    if (b.y === null) return -1;
    return sort === "lowest" ? a.y - b.y : b.y - a.y;
  });
  const rows = fallback ? figure.source.map((row) => columns.map((key) => row[key])) :
    points.map((point) => [point.range ?? point.label ?? point.x, point.y]);
  if (!rows.length) return <p className="muted">No values are available.</p>;
  return <div className="stack">
    {!fallback && <label className="field-label">Sort chart values
      <select className="field-control" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
        <option value="original">Chart order</option><option value="lowest">Lowest first</option><option value="highest">Highest first</option>
      </select>
    </label>}
    <p className="muted">Showing {Math.min(limit, rows.length)} of {rows.length} values.</p>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Exact chart values"><table>
      <thead><tr>{columns.map((column, i) => <th key={i} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.slice(0, limit).map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell == null ? "Unavailable" : String(cell)}</td>)}</tr>)}</tbody>
    </table></div>
    {rows.length > limit && <button type="button" className="btn-secondary self-start" onClick={() => setLimit(limit + 25)}>Show 25 more values</button>}
  </div>;
}

function UnusualValues({ sample }: { sample: number[] }) {
  if (sample.length < 4 || sample[0] === sample.at(-1)) return null;
  const q1 = quantile(sample, .25), median = quantile(sample, .5), q3 = quantile(sample, .75);
  const spread = q3 - q1;
  const inside = sample.filter((value) => value >= q1 - 1.5 * spread && value <= q3 + 1.5 * spread);
  if (!inside.length || !Number.isFinite(spread)) return null;
  const outside = sample.filter((value) => value < inside[0] || value > inside.at(-1)!);
  const min = sample[0], max = sample.at(-1)!;
  const scale = (value: number) => 12 + (value / 2 - min / 2) / (max / 2 - min / 2) * 276;
  return <details><summary>Inspect unusual values</summary>
    <p>{outside.length} values in the plotted sample fall beyond 1.5 times the middle-half range.</p>
    <svg viewBox="0 0 300 44" role="img" aria-label={`Box plot. Lower quartile ${q1}, median ${median}, upper quartile ${q3}.`} className="box-plot">
      <line x1={scale(inside[0])} x2={scale(inside.at(-1)!)} y1="22" y2="22" stroke="currentColor" />
      <rect x={scale(q1)} width={Math.max(1, scale(q3) - scale(q1))} y="12" height="20" fill="var(--color-brand-soft)" stroke="currentColor" />
      <line x1={scale(median)} x2={scale(median)} y1="12" y2="32" stroke="currentColor" />
      {[...new Set(outside)].slice(0, 100).map((value) => <circle key={value} cx={scale(value)} cy="22" r="2" fill="var(--color-brand)" />)}
    </svg>
    <p className="muted">Examples{outside.length ? `: ${[...new Set(outside)].slice(0, 5).map(displayNumber).join(", ")}` : " are unavailable because no values crossed the threshold."}</p>
  </details>;
}

export function Figure({ figure, lead = false, explore = false }: { figure: FigureModel; lead?: boolean; explore?: boolean }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const [viewValues, setViewValues] = useState(false);
  const hasPlot = figure.kind !== "matrix" && figure.kind !== "table";
  return <figure className={`data-figure stack${lead ? " lead-figure" : ""}`} aria-labelledby={titleId}>
    <figcaption className="stack">
      <h2 id={titleId}>{figure.title}</h2>
      <p className={lead ? "takeaway" : ""}>{figure.takeaway}</p>
      <p className="muted">{figure.scope}</p>
    </figcaption>
    {hasPlot && <div className="stack">
      <p className="axis-description">{figure.x} · {figure.y}</p>
      <Suspense fallback={<LoadingStatus className="plot-placeholder" label="Loading chart…" />}>
        <FigurePlot figure={figure} expanded={expanded} />
      </Suspense>
    </div>}
    {figure.kind === "matrix" && <Matrix figure={figure} />}
    {figure.kind === "table" && <Values figure={figure} />}
    {(hasPlot || figure.source.length > 0) && <div className="actions figure-actions">
      {hasPlot && <button className="btn-secondary" aria-expanded={viewValues} onClick={() => setViewValues(!viewValues)}>{viewValues ? "Hide values" : "View values"}</button>}
      {figure.kind === "bar" && figure.points.length > 5 &&
        <button className="btn-secondary" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Show top five" : `Show all ${figure.points.length} groups`}</button>}
      {figure.source.length > 0 && <button className="btn-secondary" onClick={() =>
        downloadRows(figure.source, `${figure.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "") || "chart"}.csv`)}>
        <Download size={16} aria-hidden="true" /> Download chart data
      </button>}
    </div>}
    {hasPlot && viewValues && <Values figure={figure} />}
    {explore && figure.sample && <UnusualValues sample={figure.sample} />}
  </figure>;
}
