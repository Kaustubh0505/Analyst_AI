import { strings } from "./api";

type Cell = string | number | boolean | null;
type Row = Record<string, Cell>;
export interface Figure {
  id: string;
  kind: "bar" | "line" | "scatter" | "histogram" | "matrix" | "table";
  title: string;
  takeaway: string;
  scope: string;
  x: string;
  y: string;
  points: { x: string | number; y: number | null; label?: string; range?: string }[];
  source: Row[];
  sample?: number[];
  matrix?: { fields: string[]; values: (number | null)[][] };
}

export interface Analysis {
  shape: { rows: number; cols: number } | null;
  columns: string[];
  insights: string[];
  insightError: boolean;
  figures: Figure[];
  matrix: Figure | null;
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
export const fieldLabel = (field: string) => field.replaceAll("_", " ");
export const displayNumber = (value: number) =>
  new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(value);

export function quantile(sorted: number[], fraction: number) {
  const position = (sorted.length - 1) * fraction;
  const index = Math.floor(position);
  const weight = position - index;
  return sorted[index] * (1 - weight) + (sorted[index + 1] ?? sorted[index]) * weight;
}

function sourceRows(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row) => row && typeof row === "object" && !Array.isArray(row)).map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, cell]) => [
      key, typeof cell === "string" || typeof cell === "boolean" || finite(cell) ? cell : null,
    ])),
  );
}

function timestamp(value: Cell | undefined) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value)) return NaN;
  const date = value.slice(0, 10);
  const day = new Date(date);
  if (!finite(+day) || day.toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(value.length > 10 && !/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value + "Z" : value);
}

function histogram(values: number[]) {
  const min = values[0], max = values.at(-1)!;
  const count = min === max ? 1 : Math.min(20, Math.ceil(Math.sqrt(values.length)));
  const bins = Array.from({ length: count }, (_, i) => {
    const interpolate = (fraction: number) => min * (1 - fraction) + max * fraction;
    const low = interpolate(i / count), high = interpolate((i + 1) / count);
    return {
      x: count === 1 ? displayNumber(min) : displayNumber(low),
      range: count === 1 ? String(min) : `[${low}, ${high}${i === count - 1 ? "]" : ")"}`,
      upper: high,
      y: 0,
    };
  });
  for (const value of values) {
    const bin = bins.find((item) => value < item.upper) ?? bins.at(-1)!;
    bin.y++;
  }
  return bins;
}

function adapt(item: unknown, index: number): Figure | null {
  const { spec, data } = object(item);
  const s = object(spec);
  const source = sourceRows(data);
  const id = `figure-${index}`;
  const x = typeof s.x === "string" ? s.x : "";
  const y = typeof s.y === "string" ? s.y : "";
  const xLabel = fieldLabel(x), yLabel = fieldLabel(y);
  const base = { id, source, points: [], x: xLabel, y: yLabel };
  if (s.type === "heatmap") return null;
  const fallback: Figure = {
    ...base, kind: "table", title: typeof s.title === "string" ? s.title : "Returned chart values",
    takeaway: source.length ? "Review the returned values in the table." : "No usable values were returned for this chart.",
    scope: "Values returned by the analysis.",
  };

  switch (s.type) {
    case "bar":
    case "pie": {
      if (!x) return fallback;
      const valueKey = y || "Count";
      const measure = !y ? "Row count" : `${/revenue|sales|price/i.test(y) ? "Total" : "Average"} ${yLabel}`;
      const points = source.flatMap((row) => finite(row[valueKey]) && row[x] != null
        ? [{ x: String(row[x]), y: row[valueKey] }] : []).sort((a, b) => b.y - a.y);
      if (!points.length) return fallback;
      return { ...base, kind: "bar", title: `${measure} by ${xLabel}`, y: measure, points,
        takeaway: points.length === 1 ? `${points[0].x} is the only group shown (${displayNumber(points[0].y)}).` :
          points[0].y === points[1].y ? `The highest value shown is ${displayNumber(points[0].y)}, shared by multiple groups.` :
          `${points[0].x} has the highest value shown (${displayNumber(points[0].y)}).`,
        scope: `${points.length} groups returned from the cleaned analysis, up to 15.` };
    }
    case "histogram": {
      const sample = source.map((row) => row[x]).filter(finite).sort((a, b) => a - b);
      if (!sample.length) return fallback;
      return { ...base, kind: "histogram", title: `How is ${xLabel} distributed?`, y: "Observations",
        points: histogram(sample), sample,
        takeaway: sample[0] === sample.at(-1) ? `All plotted values are ${displayNumber(sample[0])}.` :
          `The median is ${displayNumber(quantile(sample, .5))}. The middle half falls between ${displayNumber(quantile(sample, .25))} and ${displayNumber(quantile(sample, .75))}.`,
        scope: `First ${source.length.toLocaleString()} nonblank values from the cleaned analysis, up to 2,000.${sample.length < source.length ? ` ${sample.length} numeric values plotted.` : ""}` };
    }
    case "scatter": {
      const points = source.flatMap((row) => finite(row[x]) && finite(row[y])
        ? [{ x: row[x], y: row[y] }] : []);
      if (!points.length) return fallback;
      return { ...base, kind: "scatter", title: `How do ${xLabel} and ${yLabel} vary together?`, points,
        takeaway: "Each dot represents one record with a value for both fields.",
        scope: `First ${source.length.toLocaleString()} complete pairs returned from the cleaned analysis, up to 1,000. ${points.length} numeric pairs plotted.` };
    }
    case "line": {
      const points = source.map((row) => ({
        x: timestamp(row[x]), y: finite(row[y]) ? row[y] as number : null, label: String(row[x] ?? ""),
      }));
      if (points.length < 2 || points.some((point) => !finite(point.x)) || !points.some((point) => point.y !== null)) {
        return { ...fallback, title: `Average ${yLabel} by ${xLabel}`, scope: "Average per returned field value from the cleaned analysis." };
      }
      points.sort((a, b) => a.x - b.x);
      if (points.some((point, i) => i > 0 && point.x === points[i - 1].x)) return fallback;
      return { ...base, kind: "line", title: `Average ${yLabel} over ${xLabel}`, y: `Average ${yLabel}`, points,
        takeaway: `The series covers ${points.length.toLocaleString()} returned dates.`,
        scope: "Average at each returned date in the cleaned analysis." };
    }
    default: return fallback;
  }
}

function correlation(value: unknown): Figure | null {
  const map = object(value);
  const fields = Object.keys(map);
  const values = fields.map((field) => fields.map((other) => {
    const coefficient = object(map[field])[other];
    return finite(coefficient) && Math.abs(coefficient) <= 1 ? coefficient : null;
  }));
  let strongest: { a: string; b: string; r: number } | undefined;
  values.forEach((row, i) => row.forEach((r, j) => {
    if (i !== j && r !== null && (!strongest || Math.abs(r) > Math.abs(strongest.r))) {
      strongest = { a: fields[i], b: fields[j], r };
    }
  }));
  if (!strongest) return null;
  const { a, b, r } = strongest;
  return {
    id: "correlations", kind: "matrix", title: "How are numeric fields related?",
    takeaway: Math.abs(r) < .3 ? "The available pairs show little linear association." :
      `${fieldLabel(a)} and ${fieldLabel(b)} tend to move ${r > 0 ? "in the same direction" : "in opposite directions"} (r = ${r.toFixed(2)}).`,
    scope: "Pearson correlations from the cleaned analysis. Associations alone do not establish cause.",
    matrix: { fields, values }, source: [], points: [], x: "", y: "",
  };
}

export function normalizeAnalysis(value: unknown): Analysis {
  const payload = object(value);
  const eda = object(payload.eda_summary);
  const shape = object(eda.shape);
  const raw = [...strings(payload.insights), ...strings(payload.grouped_insights)].map((item) => item.trim());
  const figures = Array.isArray(payload.aggregated_charts) ? payload.aggregated_charts.map(adapt).filter((figure): figure is Figure => figure !== null) : [];
  const matrix = correlation(eda.correlation);

  if (!("eda_summary" in payload || "insights" in payload || "aggregated_charts" in payload)) throw new Error("Invalid analysis response");
  return {
    shape: finite(shape.rows) && finite(shape.cols) && shape.rows >= 0 && shape.cols >= 0
      ? { rows: shape.rows, cols: shape.cols } : null,
    columns: strings(eda.columns), figures: figures.filter((figure) => figure.kind !== "table" && figure.kind !== "matrix"), matrix,
    insights: [...new Set(raw.filter((item) => item && !/^LLM Error:/i.test(item)))],
    insightError: raw.some((item) => /^LLM Error:/i.test(item)),
  };
}

export function leadFigure(figures: Figure[]) {
  for (const kind of ["line", "bar", "histogram", "scatter"]) {
    const figure = figures.find((item) => item.kind === kind && (item.kind !== "table" || item.source.length));
    if (figure) return figure;
  }
}
