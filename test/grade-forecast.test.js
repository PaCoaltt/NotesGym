import test from "node:test";
import assert from "node:assert/strict";
import { buildGradeForecast, forecastCorrection, gradeForecastMetrics, schoolDate } from "../src/lib/analytics/gradeForecasts.js";

test("forecast uses dated, available grades and treats midnight as a Swiss calendar boundary", () => {
  assert.equal(schoolDate(new Date("2026-09-08T22:00:00Z")), "2026-09-09");
  const options = { subject: "Math", year: "Year", asOf: "2026-09-09" };
  const note = { matiere: "Math", annee: "Year", note: 4, date: "2026-09-01" };
  const base = buildGradeForecast([note], options);
  assert.ok(base.interval[0] < base.median && base.median < base.interval[1]);
  assert.deepEqual(buildGradeForecast([note, { ...note, note: 6, date: "2026-09-10" }, { ...note, date: "" }], options), base);
  assert.equal(buildGradeForecast([{ ...note, exclue_bulletin: true }], options), null);
});

test("experimental correction uses prior results in the same scope and compares paired errors", () => {
  const target = { subject: "Math", year: "Year", median: 5, interval: [4, 6] };
  const source = { ...target, modelVersion: 1, actual: 4.5, date: "2026-09-07" };
  const observed = Array.from({ length: 5 }, () => source);
  assert.deepEqual(forecastCorrection(observed.slice(1), target, "2026-09-09"), { corrected: null, useCorrection: false, count: 4 });
  assert.deepEqual(forecastCorrection([...observed,
    { ...source, date: "2026-09-10" }, { ...source, year: "Other" }, { ...source, actual: null },
  ], target, "2026-09-09"), { corrected: 4.75, correctedInterval: [3.75, 5.75], useCorrection: false, count: 5 });
  const compared = observed.map(row => ({ ...row, corrected: 4.75 }));
  assert.equal(forecastCorrection([...observed, ...compared.slice(1)], target, "2026-09-09").useCorrection, false);
  assert.equal(forecastCorrection(compared, target, "2026-09-09").useCorrection, true);
  assert.equal(forecastCorrection(compared.map(row => ({ ...row, corrected: 4.98 })), target, "2026-09-09").useCorrection, false);
  const paired = [{ median: 5, actual: 4.5, corrected: 4.75 }, { median: 4.5, actual: 4.5, corrected: 4.5 }];
  assert.deepEqual(gradeForecastMetrics(paired), { count: 2, mae: 0.25, bias: 0.25, withinTolerance: 0.5 });
  assert.deepEqual(gradeForecastMetrics(paired, "corrected"), { count: 2, mae: 0.125, bias: 0.125, withinTolerance: 1 });
});
