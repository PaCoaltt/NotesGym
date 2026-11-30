import { ANALYTICS_CONFIG } from "./config.js";
import { buildPredictiveDistribution, createSeededRandom, generateProjectedGrade } from "./monteCarlo.js";
import { annualPredictiveData, evaluationTime, normalizedSubject, predictiveEligible } from "./predictiveData.js";
import { chronologicalNotes } from "./subjects.js";
import { classifyVolatility, percentile, weightedAverage } from "./statistics.js";

export const FORECAST_MODEL_VERSION = 1;
export const MIN_CORRECTION_RESULTS = 5;
export const FORECAST_TOLERANCE = 0.25;
const MIN_CORRECTION_GAIN = 0.05;
const schoolCalendar = new Intl.DateTimeFormat("en", {
  timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit",
});

export function schoolDate(now = new Date()) {
  const parts = Object.fromEntries(schoolCalendar.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function sameForecastScope(forecast, { subject, year }) {
  return forecast.year === year && normalizedSubject(forecast.subject) === normalizedSubject(subject);
}

export function matchesForecastNote(forecast, note) {
  return sameForecastScope(forecast, { subject: note.matiere, year: note.annee }) && forecast.date === note.date;
}

export function buildGradeForecast(notes, { subject, year, asOf, useHistory }) {
  const cutoff = evaluationTime({ date: asOf });
  if (cutoff == null) return null;
  const observable = predictiveEligible(notes).filter(note => {
    const time = evaluationTime(note);
    return time != null && time <= cutoff;
  });
  const { annualNotes, predictiveNotes } = annualPredictiveData(observable, year, { asOf, useHistory });
  const current = chronologicalNotes(annualNotes.filter(note => String(note.matiere || "").trim() === subject));
  if (!current.length) return null;

  const model = buildPredictiveDistribution(predictiveNotes, {
    subjectNote: current.at(-1), currentYear: year, asOf, useHistory,
  });
  if (model) return { median: model.median, interval: model.interval };

  const { minimumSpread, minimumSparseSpread } = ANALYTICS_CONFIG.predictive;
  const volatility = classifyVolatility(current.map(note => Number(note.note)));
  const spread = Math.max(minimumSpread, minimumSparseSpread, volatility.value || 0);
  const average = weightedAverage(current);
  const random = createSeededRandom();
  const samples = Array.from({ length: ANALYTICS_CONFIG.simulations }, () =>
    generateProjectedGrade(average, spread, random)).sort((a, b) => a - b);
  return { median: percentile(samples, 0.5), interval: [percentile(samples, 0.1), percentile(samples, 0.9)] };
}

export function forecastCorrection(forecasts, target, date) {
  const observed = forecasts.filter(row => row.actual != null && row.date <= date &&
    row.modelVersion === FORECAST_MODEL_VERSION && sameForecastScope(row, target));
  const count = observed.length;
  if (count < MIN_CORRECTION_RESULTS) return { corrected: null, useCorrection: false, count };
  const errors = observed
    .map(row => row.actual - row.median)
    .sort((a, b) => a - b);
  const adjustment = Math.max(-0.5, Math.min(0.5, percentile(errors, 0.5) * count / (count + MIN_CORRECTION_RESULTS)));
  const paired = observed.filter(row => row.corrected != null);
  const useCorrection = paired.length >= MIN_CORRECTION_RESULTS &&
    gradeForecastMetrics(paired).mae - gradeForecastMetrics(paired, "corrected").mae >= MIN_CORRECTION_GAIN;
  const { min, max } = ANALYTICS_CONFIG.swiss;
  const apply = grade => Math.min(max, Math.max(min, grade + adjustment));
  return { corrected: apply(target.median), correctedInterval: target.interval.map(apply), useCorrection, count };
}

export function gradeForecastMetrics(forecasts, prediction = "median") {
  const errors = forecasts.filter(row => row.actual != null && row[prediction] != null)
    .map(row => row[prediction] - row.actual);
  const count = errors.length;
  if (!count) return null;
  return {
    count,
    mae: errors.reduce((sum, error) => sum + Math.abs(error), 0) / count,
    bias: errors.reduce((sum, error) => sum + error, 0) / count,
    withinTolerance: errors.filter(error => Math.abs(error) <= FORECAST_TOLERANCE).length / count,
  };
}
