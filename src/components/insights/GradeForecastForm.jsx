import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { schoolDate } from "@/lib/analytics/gradeForecasts";
import { gradeForecastQueryKey } from "./useGradeForecasts";

const fieldClass = "block w-full min-h-11 rounded-lg bg-[#e0e5eb] border border-slate-300 px-3 py-2 mt-1";

export default function GradeForecastForm({ subjects, year, useHistory, historyLinks, accountId, language, t }) {
  const [subject, setSubject] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () => base44.gradeForecasts.create({
      subject: selectedSubject, year, name, date, useHistory, historyLinks, accountId,
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: gradeForecastQueryKey(accountId) }),
  });
  const selectedSubject = subjects.some(item => item.subject === subject) ? subject : subjects[0]?.subject || "";
  const today = schoolDate();
  const format = new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const saved = save.data;
  const median = saved?.useCorrection ? saved.corrected : saved?.median;
  const interval = saved?.useCorrection ? saved.correctedInterval : saved?.interval;
  const error = save.error?.status === 422 ? t.unavailable : save.error?.status === 409 ? t.existingGrade : t.saveError;

  return <section className="neu-card space-y-4">
    <div>
      <h2 className="text-xl font-bold text-slate-700">{t.createTitle}</h2>
      <p className="mt-1 text-sm text-slate-600">{t.dateHelp}</p>
    </div>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      if (!save.isPending && date > today && name.trim()) save.mutate();
    }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm text-slate-700">{t.subject}
          <select className={fieldClass} required value={selectedSubject} onChange={event => setSubject(event.target.value)}>
            {subjects.map(item => <option key={item.subject}>{item.subject}</option>)}
          </select>
        </label>
        <label className="text-sm text-slate-700">{t.name}
          <input className={fieldClass} required maxLength={160} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="text-sm text-slate-700">{t.date}
          <input className={fieldClass} required type="date" value={date} onChange={event => setDate(event.target.value)} />
        </label>
      </div>
      <button type="submit" className="min-h-11 rounded-xl bg-slate-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
        disabled={save.isPending || !accountId || !selectedSubject || !name.trim() || date <= today}>
        {save.isPending ? t.saving : t.save}
      </button>
    </form>
    {save.isError && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {saved && <p role="status" className="text-sm text-slate-700">
      <strong>{t.saved}</strong> · {saved.name} · {format.format(median)}/6 · P10–P90 {interval.map(value => format.format(value)).join("–")}
      {saved.useCorrection && <> · {t.applied}</>}
    </p>}
  </section>;
}
