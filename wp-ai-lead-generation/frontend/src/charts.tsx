import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TEMP_LABEL, fmt } from "./ui";

const AXIS = { stroke: "var(--axis)", tick: { fill: "var(--muted)", fontSize: 12 }, tickLine: false };
const TOOLTIP = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 13, color: "var(--ink)" },
  labelStyle: { color: "var(--ink)", fontWeight: 600 },
  itemStyle: { color: "var(--ink-2)" },
  cursor: { fill: "var(--surface-2)" },
};
const LEGEND = { wrapperStyle: { fontSize: 13, color: "var(--ink-2)" }, iconType: "square" as const, iconSize: 10 };

type TempKey = "hot" | "warm" | "cold" | "unscored";
const TEMPS: TempKey[] = ["hot", "warm", "cold", "unscored"];

/** Part-to-whole split of open prospects. Each segment links to the filtered lead list. */
export function TemperatureSplit({ counts }: { counts: Partial<Record<TempKey, number>> }) {
  const total = TEMPS.reduce((s, t) => s + (counts[t] ?? 0), 0);
  if (!total) return <p className="text-sm text-muted">No open prospects yet.</p>;
  return (
    <div>
      <div className="flex h-4 gap-[2px] rounded overflow-hidden" role="img" aria-label="Prospects by temperature">
        {TEMPS.filter((t) => counts[t]).map((t) => (
          <div
            key={t}
            title={`${TEMP_LABEL[t]}: ${fmt(counts[t])} (${Math.round((100 * (counts[t] ?? 0)) / total)}%)`}
            style={{ width: `${(100 * (counts[t] ?? 0)) / total}%`, background: `var(--${t})`, minWidth: 4 }}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
        {TEMPS.map((t) => (
          <Link key={t} to={`/leads?temperature=${t}`} className="rounded-lg p-2 -m-2 hover:bg-surface-2">
            <div className="flex items-center gap-2 text-sm text-ink-2">
              <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: `var(--${t})` }} />
              {TEMP_LABEL[t]}
            </div>
            <div className="text-2xl font-semibold mt-0.5">{fmt(counts[t])}</div>
            <div className="text-xs text-muted">{Math.round((100 * (counts[t] ?? 0)) / total)}%</div>
          </Link>
        ))}
      </div>
    </div>
  );
}

export function DailyLeadsChart({ data }: { data: { day: string; whatsapp: number; import: number }[] }) {
  const rows = data.map((d) => ({ ...d, label: new Date(d.day).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) }));
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...AXIS} allowDecimals={false} axisLine={false} />
          <Tooltip {...TOOLTIP} />
          <Legend {...LEGEND} />
          <Bar dataKey="whatsapp" name="WhatsApp" stackId="a" fill="var(--series-1)" stroke="var(--surface)" strokeWidth={1} />
          <Bar dataKey="import" name="Imported" stackId="a" fill="var(--series-2)" stroke="var(--surface)" strokeWidth={1} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ProgramTemperatureChart({ data }: { data: { program: string; hot: number; warm: number; cold: number; unscored: number }[] }) {
  if (!data.length) return <p className="text-sm text-muted">No prospects yet.</p>;
  return (
    <div style={{ height: Math.max(160, data.length * 34 + 60) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, left: 8, bottom: 0 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis type="number" {...AXIS} allowDecimals={false} />
          <YAxis type="category" dataKey="program" {...AXIS} width={110} axisLine={false} />
          <Tooltip {...TOOLTIP} />
          <Legend {...LEGEND} />
          {TEMPS.map((t, i) => (
            <Bar key={t} dataKey={t} name={TEMP_LABEL[t]} stackId="t" fill={`var(--${t})`} stroke="var(--surface)" strokeWidth={1}
              radius={i === TEMPS.length - 1 ? [0, 4, 4, 0] : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StudentsByProgramChart({ data }: { data: { program: string; people: number }[] }) {
  if (!data.length) return <p className="text-sm text-muted">No enrollments matched to programs.</p>;
  return (
    <div style={{ height: Math.max(160, data.length * 30 + 30) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, left: 8, bottom: 0 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis type="number" {...AXIS} allowDecimals={false} />
          <YAxis type="category" dataKey="program" {...AXIS} width={150} axisLine={false} />
          <Tooltip {...TOOLTIP} formatter={(v: number) => [fmt(v), "Students"]} />
          <Bar dataKey="people" name="Students" fill="var(--series-1)" radius={[0, 4, 4, 0]}
            label={{ position: "right", fill: "var(--ink-2)", fontSize: 12, formatter: (v: number) => fmt(v) }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
