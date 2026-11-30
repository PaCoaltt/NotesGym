import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { AuthStore } from "../server/auth-store.js";
import { migrateAuth } from "../server/migrate-auth.js";
import { legacyFixture } from "./helpers/legacy-fixture.js";

const baseNote = { matiere: "Math", note: 4, coefficient: 1, annee: "My year", semestre: "Semestre 1", date: "2026-09-01" };
async function startServer(directory, now) {
  const args = now ? ["--import", "data:text/javascript," + encodeURIComponent(`
    const NativeDate = Date;
    globalThis.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [${JSON.stringify(now)}])); }
      static now() { return NativeDate.parse(${JSON.stringify(now)}); }
    };
  `), "server.js"] : ["server.js"];
  const child = spawn(process.execPath, args, { cwd: process.cwd(), windowsHide: true,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(NOTESGYM_|SMTP_)/i.test(key))), NODE_ENV: "test", PORT: "0", NOTESGYM_DATA_DIR: directory }, stdio: ["ignore", "pipe", "pipe"] });
  const base = await new Promise((resolve, reject) => {
    let output = ""; let errors = "";
    const timeout = setTimeout(() => { child.kill(); reject(new Error("Test server startup timed out")); }, 15000);
    child.stderr.on("data", data => { errors += data; });
    child.once("exit", () => { clearTimeout(timeout); reject(new Error("Test server exited: " + errors)); });
    child.stdout.on("data", data => {
      output += data;
      const match = /localhost:(\d+)/.exec(output);
      if (match) { clearTimeout(timeout); resolve("http://127.0.0.1:" + match[1]); }
    });
  });
  return { base, child, stop: () => new Promise(resolve => { child.once("exit", resolve); child.kill(); }) };
}
async function login(base, email) {
  const response = await fetch(base + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "test-only" }) });
  assert.equal(response.status, 200);
  return { cookie: response.headers.get("set-cookie").split(";")[0], user: (await response.json()).user };
}
async function request(base, session, endpoint, method = "GET", body) {
  const response = await fetch(base + endpoint, { method, headers: { "content-type": "application/json", ...(session ? { cookie: session.cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: response.status, data: await response.json() };
}

test("account simulation API syncs devices, consumes notes once, isolates users and persists restart", async t => {
  const temporaryRoot = path.join(process.cwd(), ".notesgym-test-data");
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(path.join(temporaryRoot, "simulation-api-"));
  await legacyFixture(directory, ["first@example.invalid", "second@example.invalid"]);
  let server = await startServer(directory);
  t.after(async () => { if (server) await server.stop(); });
  const a = await login(server.base, "first@example.invalid");
  const deviceB = await login(server.base, "first@example.invalid");
  const other = await login(server.base, "second@example.invalid");
  assert.equal((await request(server.base, null, "/api/simulation-settings")).status, 401);
  const created = await request(server.base, a, "/api/notes", "POST", baseNote); assert.equal(created.status, 201);
  const patch = (session, changes, requestId = randomUUID()) => request(server.base, session, "/api/simulation-settings", "PATCH", { changes, accountId: session.user.id, requestId });
  const get = session => request(server.base, session, "/api/simulation-settings");
  const saved = await patch(a, { "My year": { Math: { remaining: 4, coefficient: 2 } } }); assert.equal(saved.status, 200);
  assert.equal((await get(deviceB)).data.plans["My year"].Math.remaining, 4);
  assert.equal((await get(deviceB)).data.plans["My year"].Math.coefficient, 2);
  assert.deepEqual((await get(other)).data.plans, {});
  assert.equal((await request(server.base, other, "/api/simulation-settings/migrate", "POST", { accountId: a.user.id, plans: {} })).status, 403);
  assert.equal((await request(server.base, other, "/api/simulation-settings", "PATCH", { accountId: a.user.id, changes: { "My year": { Math: { remaining: 19 } } } })).status, 403);
  await request(server.base, other, "/api/notes", "POST", baseNote);
  await patch(other, { "My year": { Math: { remaining: 8 } } });
  assert.equal((await get(a)).data.plans["My year"].Math.remaining, 4);
  await request(server.base, a, "/api/notes", "POST", { ...baseNote, date: "2026-09-02" });
  const simultaneous = await Promise.all([get(a), get(deviceB)]);
  assert.ok(simultaneous.every(result => result.data.plans["My year"].Math.remaining === 3));
  assert.equal((await get(a)).data.plans["My year"].Math.remaining, 3);
  await patch(a, { "My year": { Math: { coefficient: 3 } } });
  assert.equal((await get(deviceB)).data.plans["My year"].Math.remaining, 3);
  const concurrent = await Promise.all([patch(a, { "My year": { Math: { coefficient: 4 } } }), patch(deviceB, { "My year": { Math: { remaining: 6 } } })]);
  assert.ok(concurrent.every(result => result.status === 200));
  const merged = (await get(a)).data.plans["My year"].Math;
  assert.equal(merged.remaining, 6); assert.equal(merged.coefficient, 4);
  const invalid = await patch(a, { "My year": { Math: { remaining: -1 } } }); assert.equal(invalid.status, 400);
  assert.equal((await get(a)).data.plans["My year"].Math.remaining, 6);
  await request(server.base, a, "/api/notes", "POST", { ...baseNote, exclue_bulletin: true });
  await request(server.base, a, "/api/notes", "POST", { ...baseNote, archived: true });
  assert.equal((await get(a)).data.plans["My year"].Math.remaining, 6);
  await request(server.base, a, "/api/notes/" + created.data.id, "PATCH", { note: 5 });
  assert.equal((await get(a)).data.plans["My year"].Math.remaining, 6);
  const legacy = await request(server.base, a, "/api/notes", "POST", { ...baseNote, annee: "Imported year" });
  await request(server.base, a, "/api/notes", "POST", { ...baseNote, annee: "Imported year", date: "2026-09-03" });
  assert.equal((await get(a)).data.plans["Imported year"].Math.remaining, 2);
  const migrated = await request(server.base, a, "/api/simulation-settings/migrate", "POST", { accountId: a.user.id, plans: {
    "Imported year": { Math: { remaining: 4, coefficient: 2, knownNoteIds: ["id:" + legacy.data.id] } },
    "My year": { Math: { remaining: 19, coefficient: 19 } },
  } });
  assert.equal(migrated.status, 200); assert.equal(migrated.data.plans["Imported year"].Math.remaining, 3);
  assert.equal(migrated.data.plans["My year"].Math.remaining, 6);
  await request(server.base, a, "/api/simulation-settings/migrate", "POST", { accountId: a.user.id, plans: { "Imported year": { Math: { remaining: 19 } } } });
  assert.equal((await get(a)).data.plans["Imported year"].Math.remaining, 3);
  assert.equal((await get(other)).data.plans["My year"].Math.remaining, 8);
  await request(server.base, a, "/api/notes", "POST", { ...baseNote, matiere: "Retry" });
  const requestId = randomUUID();
  await patch(a, { "My year": { Retry: { remaining: 4 } } }, requestId);
  await request(server.base, a, "/api/notes", "POST", { ...baseNote, matiere: "Retry", date: "2026-09-04" });
  const replay = await patch(a, { "My year": { Retry: { remaining: 4 } } }, requestId);
  assert.equal(replay.data.plans["My year"].Retry.remaining, 3);
  await Promise.all([patch(a, { "My year": { Math: { coefficient: 4 } } }), patch(other, { "My year": { Math: { coefficient: 1.5 } } })]);
  assert.equal((await get(a)).data.plans["My year"].Math.coefficient, 4);
  assert.equal((await get(other)).data.plans["My year"].Math.coefficient, 1.5);
  await server.stop(); server = null;
  server = await startServer(directory);
  const fresh = await login(server.base, "first@example.invalid");
  const restored = (await get(fresh)).data;
  assert.equal(restored.plans["My year"].Math.remaining, 6);
  assert.equal(restored.plans["My year"].Math.coefficient, 4);
  assert.equal(restored.plans["Imported year"].Math.remaining, 3);
  assert.equal(restored.plans["My year"].Retry.remaining, 3);
});

test("grade forecasts freeze before an exam and link atomically to an account's actual grade", async t => {
  const temporaryRoot = path.join(process.cwd(), ".notesgym-test-data");
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(path.join(temporaryRoot, "grade-forecast-api-"));
  await legacyFixture(directory, ["first@example.invalid", "second@example.invalid"]);
  let server = await startServer(directory, "2026-09-10T10:00:00Z");
  t.after(async () => { if (server) await server.stop(); });
  let session = await login(server.base, "first@example.invalid");
  let other = await login(server.base, "second@example.invalid");
  const endpoint = "/api/grade-forecasts";
  const target = { accountId: session.user.id, subject: "Math", year: "My year", name: "Exam", date: "2026-09-14" };
  const link = {
    ...baseNote, note: 4.8, date: target.date, nom_evaluation: target.name, forecastAccountId: session.user.id,
  };
  const create = changes => request(server.base, session, endpoint, "POST", { ...target, ...changes });
  assert.equal((await request(server.base, null, endpoint)).status, 401);
  assert.equal((await create({})).status, 422);
  await request(server.base, session, "/api/notes", "POST", baseNote);
  assert.equal((await create({ date: "2026-09-10" })).status, 422);
  assert.equal((await create({ date: "2026-09-31" })).status, 400);
  const saved = await create({});
  assert.equal(saved.status, 201);
  assert.equal(saved.data.createdAt, "2026-09-10T10:00:00.000Z");
  assert.equal(saved.data.corrected, null);
  assert.equal(saved.data.interval.length, 2);
  assert.deepEqual((await create({})).data, saved.data);
  assert.deepEqual((await request(server.base, other, endpoint)).data, []);
  const linkedGrade = { ...link, gradeForecastId: saved.data.id };
  assert.equal((await request(server.base, session, "/api/notes", "POST", linkedGrade)).status, 409);

  await server.stop();
  server = null;
  server = await startServer(directory, "2026-09-14T13:00:00Z");
  session = await login(server.base, "first@example.invalid");
  other = await login(server.base, "second@example.invalid");
  assert.deepEqual((await request(server.base, session, endpoint)).data, [saved.data]);
  assert.equal((await request(server.base, other, "/api/notes", "POST", linkedGrade)).status, 403);
  assert.equal((await request(server.base, other, "/api/notes", "POST", { ...linkedGrade, forecastAccountId: other.user.id })).status, 404);
  assert.equal((await request(server.base, session, "/api/notes", "POST", { ...linkedGrade, matiere: "French" })).status, 409);
  const attempts = await Promise.all([
    request(server.base, session, "/api/notes", "POST", linkedGrade),
    request(server.base, session, "/api/notes", "POST", linkedGrade),
  ]);
  assert.deepEqual(attempts.map(item => item.status).sort(), [201, 409]);
  const result = attempts.find(item => item.status === 201).data;
  const status = async () => (await request(server.base, session, endpoint)).data[0];
  assert.deepEqual(await status(), { ...saved.data, actual: 4.8, noteId: result.id });
  const noteEndpoint = "/api/notes/" + result.id;
  assert.equal((await request(server.base, session, noteEndpoint, "PATCH", { note: 5 })).status, 200);
  assert.equal((await status()).actual, 5);
  assert.equal((await request(server.base, session, noteEndpoint, "PATCH", { date: "2026-09-13" })).status, 409);
  assert.equal((await request(server.base, session, noteEndpoint, "PATCH", { gradeForecastId: null, forecastAccountId: session.user.id })).status, 200);
  assert.deepEqual(await status(), saved.data);
  assert.equal((await request(server.base, session, noteEndpoint, "PATCH", { gradeForecastId: saved.data.id, forecastAccountId: session.user.id })).status, 200);
  assert.equal((await request(server.base, session, noteEndpoint, "DELETE")).status, 200);
  assert.deepEqual(await status(), saved.data);
});

test("a linked forecast survives auth migration and a verified email change", async t => {
  const temporaryRoot = path.join(process.cwd(), ".notesgym-test-data");
  await mkdir(temporaryRoot, { recursive: true });
  const directory = await mkdtemp(path.join(temporaryRoot, "grade-forecast-migration-"));
  const forecast = {
    id: randomUUID(), subject: "Math", year: "My year", name: "Exam",
    date: "2026-09-14", createdAt: "2026-09-10T10:00:00Z",
  };
  const note = {
    ...baseNote, id: randomUUID(), date: forecast.date, nom_evaluation: forecast.name,
    gradeForecastId: forecast.id, created_date: "2026-09-14T10:00:00.000Z",
  };
  const [owner, other] = await legacyFixture(directory, ["first@example.invalid", "second@example.invalid"], {
    migrate: false, notes: ([user]) => [{ ...note, created_by: user.email }],
  });
  const forecastFile = path.join(directory, "grade-forecasts.json");
  const forecastData = JSON.stringify([{ userId: owner.id, forecast }]);
  await writeFile(forecastFile, forecastData);
  await migrateAuth(directory, { apply: true, policy: "preserve-access" });
  assert.equal(await readFile(forecastFile, "utf8"), forecastData);

  const nextEmail = "next@example.invalid";
  const afterExam = "2026-09-14T13:00:00Z";
  const store = new AuthStore(path.join(directory, "auth.sqlite"), { now: () => Date.parse(afterExam) });
  const emailToken = store.issue(owner.id, "email", nextEmail);
  store.close();
  const server = await startServer(directory, afterExam);
  t.after(() => server.stop());
  const endpoint = "/api/grade-forecasts";
  const expected = [{ ...forecast, noteId: note.id, actual: note.note }];
  const before = await login(server.base, owner.email);
  assert.deepEqual(await request(server.base, before, endpoint), { status: 200, data: expected });
  assert.equal((await request(server.base, before, "/api/auth/verify-email", "POST", { token: emailToken, kind: "email" })).status, 200);
  assert.equal((await request(server.base, before, endpoint)).status, 401);
  const after = await login(server.base, nextEmail);
  assert.equal(after.user.id, owner.id);
  assert.deepEqual(await request(server.base, after, endpoint), { status: 200, data: expected });
  assert.deepEqual(await request(server.base, await login(server.base, other.email), endpoint), { status: 200, data: [] });
  const duplicate = await request(server.base, after, "/api/notes", "POST", { ...note, forecastAccountId: owner.id });
  assert.deepEqual(duplicate, { status: 409, data: { error: "Forecast already has a grade" } });
});
