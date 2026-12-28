// Ebene 2 – Speicherschicht mit nachgebildetem localStorage: Auch bei defekten Daten oder vollem
// Speicher geht nichts verloren (Verfassung VI, docs/datenformate.md B1 und B6).
// Die Schlüssel stehen bewusst fest im Test: Auf den Geräten der Nutzer liegen Daten darunter.

import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { loadLog, loadPlans, saveLog, savePlans } from "../js/log-storage.js";
import { testLog, testPlan } from "./hilfen/testplan.js";

const LOG = "trainingsplan.log.v1";
const PLAN = "trainingsplan.plan";
const PREVIOUS_PLAN = "trainingsplan.plan.previous";

let stored;       // Inhalt des Speichers
let writesLeft;   // so viele Schreibvorgänge gelingen noch

beforeEach(() => {
  stored = {};
  writesLeft = Infinity;
  globalThis.localStorage = {
    getItem: (key) => stored[key] ?? null,
    setItem: (key, value) => {
      if (writesLeft <= 0) throw new Error("Speicher voll");
      writesLeft -= 1;
      stored[key] = String(value);
    },
    removeItem: (key) => { delete stored[key]; }
  };
});

const training = { date: "2027-01-11", entries: { kniebeuge: { target: "3×8", power: "ok", reps: 8, weight: 60 } } };
const record = (title) => ({ loadedAt: "2027-01-04T08:00:00.000Z", plan: { ...testPlan(), title } });

test("Protokoll speichern und laden", () => {
  assert.equal(loadLog().status, "leer");
  const log = testLog([training]);
  assert.equal(saveLog(log), true);
  assert.deepEqual(loadLog(), { log, status: "ok" });
});

test("Speicher voll: Fehlschlag wird gemeldet, der alte Stand bleibt", () => {
  saveLog(testLog([training]));
  const before = { ...stored };
  writesLeft = 0;
  assert.equal(saveLog(testLog()), false);
  assert.deepEqual(stored, before);
});

test("altes Format: umgewandelt, vorheriger Stand als Kopie", () => {
  const old = JSON.stringify(testLog([training], { schema: 2 }));
  stored[LOG] = old;
  assert.deepEqual(loadLog().log.sessions, testLog([training]).sessions);
  assert.equal(JSON.parse(stored[LOG]).schema, 4);
  assert.equal(stored["trainingsplan.log.backup"], old);
});

test("altes Format bei vollem Speicher: nichts wird verändert", () => {
  stored[LOG] = JSON.stringify(testLog([training], { schema: 2 }));
  const before = { ...stored };
  writesLeft = 0;
  assert.equal(loadLog().status, "zu-neu");
  assert.deepEqual(stored, before);
});

test("unlesbares Protokoll wird beiseitegelegt", () => {
  stored[LOG] = "{kaputt";
  assert.equal(loadLog().status, "defekt");
  assert.equal(stored["trainingsplan.log.defekt"], "{kaputt");
});

test("Pläne speichern und laden", () => {
  assert.equal(savePlans({ current: record("Neu"), previous: record("Alt") }), true);
  const { current, previous } = loadPlans();
  assert.deepEqual([current, previous], [record("Neu"), record("Alt")]);
});

test("Speicher wird mitten im Planwechsel voll: beide alten Pläne bleiben", () => {
  savePlans({ current: record("Neu"), previous: record("Alt") });
  const before = { ...stored };
  const setItem = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    if (key === PREVIOUS_PLAN) throw new Error("Speicher voll");
    setItem(key, value);
  };
  assert.equal(savePlans({ current: record("Dritter"), previous: record("Neu") }), false);
  assert.deepEqual(stored, before);
});

test("unlesbarer Plan wird beiseitegelegt, ein früherer defekter Stand nicht überschrieben", () => {
  stored["trainingsplan.plan.defekt"] = "früherer Stand";
  stored[PLAN] = "{kaputt";
  assert.equal(loadPlans().broken, true);
  assert.equal(stored["trainingsplan.plan.defekt"], "früherer Stand");
  assert.ok(Object.values(stored).includes("{kaputt"));
});
