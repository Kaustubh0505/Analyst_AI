import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from "recharts";
import { displayNumber } from "../lib/figures";
import type { Figure } from "../lib/figures";

const color = "var(--color-brand)";
const grid = <CartesianGrid stroke="var(--color-subtle)" strokeDasharray="4 4" />;
const tooltipStyle = { background: "var(--color-surface)", border: 0, borderRadius: "var(--radius)", boxShadow: "var(--shadow-raised)" };
const date = (value: number) => new Intl.DateTimeFormat(undefined, {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
}).format(value);

export default function FigurePlot({ figure, expanded }: { figure: Figure; expanded: boolean }) {
  const { kind, x, y, points } = figure;
  const plotted = kind === "bar" && !expanded ? points.slice(0, 5) : points;
  const height = kind === "bar" ? Math.max(240, plotted.length * 32 + 48) : 256;
  return <div className="plot-frame" style={{ height }}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      {kind === "bar" ? <BarChart data={plotted} layout="vertical" margin={{ right: 16 }}>
        {grid}<XAxis type="number" tickFormatter={displayNumber} domain={[(min: number) => Math.min(min, 0), (max: number) => Math.max(max, 0)]} />
        <YAxis type="category" dataKey="x" width={96} tickFormatter={(label) => label.length > 15 ? label.slice(0, 12).trimEnd() + "…" : label} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-soft)" }} formatter={(value) => [value, y]} /><Bar dataKey="y" fill={color} isAnimationActive={false} />
      </BarChart> : kind === "histogram" ? <BarChart data={plotted} barCategoryGap={0} barGap={0} margin={{ right: 16 }}>
        {grid}<XAxis dataKey="x" allowDuplicatedCategory /><YAxis allowDecimals={false} width={48} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(_, payload) => payload[0]?.payload.range} formatter={(value) => [value, y]} />
        <Bar dataKey="y" fill={color} stroke="white" strokeWidth={.5} isAnimationActive={false} />
      </BarChart> : kind === "line" ? <LineChart data={plotted} margin={{ right: 24 }}>
        {grid}<XAxis type="number" scale="time" dataKey="x" domain={["dataMin", "dataMax"]} tickFormatter={date} minTickGap={32} />
        <YAxis domain={["auto", "auto"]} tickFormatter={displayNumber} width={64} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(value, payload) => payload[0]?.payload.label ?? date(Number(value))} formatter={(value) => [value, y]} />
        <Line type="linear" dataKey="y" stroke={color} strokeWidth={2} dot={plotted.length <= 30} connectNulls={false} isAnimationActive={false} />
      </LineChart> : <ScatterChart margin={{ right: 16 }}>
        {grid}<XAxis type="number" dataKey="x" name={x} domain={["auto", "auto"]} tickFormatter={displayNumber} />
        <YAxis type="number" dataKey="y" name={y} domain={["auto", "auto"]} tickFormatter={displayNumber} width={64} />
        <Tooltip contentStyle={tooltipStyle} /><Scatter data={plotted} fill={color} fillOpacity={.65} isAnimationActive={false} />
      </ScatterChart>}
    </ResponsiveContainer>
  </div>;
}
