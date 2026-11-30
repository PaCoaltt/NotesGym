import { gradeForecastMetrics } from "@/lib/analytics/gradeForecasts";
import { normalizedSubject } from "@/lib/analytics/predictiveData";
import { useGradeForecasts } from "@/components/insights/useGradeForecasts";

const cell = "px-3 py-2 text-left align-top";

export default function GradeForecastPanel({ language, t }) {
  const { data: forecasts = [], isPending, isError } = useGradeForecasts();
  const format = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const percent = new Intl.NumberFormat(language, { style: "percent" });
  const timestamp = new Intl.DateTimeFormat(language, { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zurich" });
  const groups = new Map();
  const ordered = [...forecasts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  for (const forecast of ordered) {
    const key = normalizedSubject(forecast.subject);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(forecast);
  }
  const pairsByScope = Map.groupBy(ordered.filter(forecast => forecast.corrected != null && forecast.actual != null),
    forecast => JSON.stringify([normalizedSubject(forecast.subject), forecast.year]));

  return <section className="space-y-5 text-slate-700">
    <div className="neu-card space-y-3">
      <h2 className="text-xl font-bold">{t.title}</h2>
      {isPending && <p role="status">…</p>}
      {isError && <p role="alert">{t.loadError}</p>}
      {!isPending && !isError && !ordered.length && <p>{t.empty}</p>}
      {ordered.length > 0 && <>
        <p className="text-sm">{t.scale}</p>
        <MetricTable firstColumn={t.subject} t={t} format={format} signed={signed} percent={percent}
          rows={[...groups.values()].map(group => ({ label: group[0].subject, metrics: gradeForecastMetrics(group) }))} />
      </>}
    </div>
    {ordered.length > 0 && <>
      <div className="neu-card space-y-3">
        <h3 className="font-bold">{t.paired}</h3>
        <p className="text-sm">{t.correctionHelp}</p>
        {pairsByScope.size ? [...pairsByScope].map(([key, pairs]) => <div key={key}>
          <h4 className="text-sm font-semibold">{pairs[0].subject} · {pairs[0].year}</h4>
          <MetricTable firstColumn="" t={t} format={format} signed={signed} percent={percent} rows={[
            { label: t.raw, metrics: gradeForecastMetrics(pairs) },
            { label: t.corrected, metrics: gradeForecastMetrics(pairs, "corrected") },
          ]} />
        </div>) : <p className="text-sm">{t.noPairs}</p>}
      </div>
      <ul className="neu-card divide-y divide-slate-300">
        {ordered.map(forecast => <li key={forecast.id} className="py-3 first:pt-0 last:pb-0">
          <p className="font-semibold">{forecast.name}</p>
          <p className="text-sm">{forecast.subject} · {forecast.year} · <time dateTime={forecast.date}>{forecast.date}</time></p>
          <p className="text-xs text-slate-600">{t.savedAt} <time dateTime={forecast.createdAt}>{timestamp.format(new Date(forecast.createdAt))}</time></p>
          <p className="mt-1 text-sm">
            {t.raw} {format.format(forecast.median)} · P10–P90 {forecast.interval.map(value => format.format(value)).join("–")}
            {forecast.corrected != null && <> · {forecast.useCorrection ? t.applied : t.corrected} {format.format(forecast.corrected)}</>}
          </p>
          <p className="text-sm">{forecast.actual == null ? t.pending :
            <>{t.actual} {format.format(forecast.actual)} · {t.error} {signed.format(forecast.median - forecast.actual)}</>}</p>
        </li>)}
      </ul>
    </>}
  </section>;
}

function MetricTable({ firstColumn, t, rows, format, signed, percent }) {
  return <div className="overflow-x-auto">
    <table className="w-full min-w-max text-sm">
      <thead><tr>
        {[firstColumn, t.count, t.mae, t.tolerance, t.bias].map(label => <th key={label} scope="col" className={cell}>{label}</th>)}
      </tr></thead>
      <tbody>{rows.map(({ label, metrics }) => <tr className="border-t border-slate-300" key={label}>
        <th scope="row" className={cell}>{label}</th>
        <td className={cell}>{metrics?.count ?? 0}</td>
        <td className={cell}>{metrics ? format.format(metrics.mae) : "—"}</td>
        <td className={cell}>{metrics ? percent.format(metrics.withinTolerance) : "—"}</td>
        <td className={cell}>{metrics ? signed.format(metrics.bias) : "—"}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
