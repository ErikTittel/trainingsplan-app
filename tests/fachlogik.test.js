// Ebene 1 – Regeln, die in docs/datenformate.md festgelegt sind, direkt an den Fachmodulen.
// Hier stehen nur Regeln mit vielen Sonderfällen; Abläufe prüft app.test.js.
// Wandert eine Funktion in ein anderes Modul, ändern sich nur die Importe.

import assert from "node:assert/strict";
import { describe, mock, test } from "node:test";
import { initialWeek, nextWorkout, phaseForWeek } from "../js/calendar.js";
import { repsTarget } from "../js/format.js";
import { currentSession, mergeLog, parseImport, validateEntry } from "../js/log.js";
import { performanceScore } from "../js/performance.js";
import { compareWithLog, parsePlanFile, validatePlan } from "../js/plan.js";
import { testLog, testPlan } from "./hilfen/testplan.js";

describe("Plandatei", () => {
  test("gültiger Plan: Einheiten nach Wochentag, Übungen nummeriert, Werte je Phase, Inhalt unverändert", () => {
    const { plan, raw } = parsePlanFile(JSON.stringify(testPlan()));
    assert.equal(plan.totalWeeks, 8);
    assert.deepEqual(plan.workouts.map((workout) => workout.id), ["e1", "e2"]);
    assert.deepEqual(plan.workouts[0].exercises.map((exercise) => exercise.number), ["1", "2", "3"]);
    assert.deepEqual(plan.workouts[0].exercises[1].phaseProgression, { phase1: "3×5", phase2: "3×5" });
    assert.deepEqual(raw, testPlan());
  });

  // Jede Zeile macht genau eine Sache am gültigen Plan kaputt.
  const kniebeuge = (plan) => plan.workouts[1].exercises[0];
  const mistakes = {
    "ohne Titel": (plan) => { plan.title = ""; },
    "ohne Sicherheitsregeln": (plan) => { delete plan.safetyRules; },
    "ohne Phasen": (plan) => { plan.periodization.phases = []; },
    "Lücke zwischen den Phasen": (plan) => { plan.periodization.phases[1].firstWeek = 6; },
    "Entlastungswoche außerhalb der Phase": (plan) => { plan.periodization.phases[0].deloadWeek = 5; },
    "ohne Einheiten": (plan) => { plan.workouts = []; },
    "unbekannter Wochentag": (plan) => { plan.workouts[0].day = "Montag"; },
    "zwei Einheiten am selben Tag": (plan) => { plan.workouts[0].day = "Mo"; },
    "Aufwärmen ohne Schritte": (plan) => { plan.workouts[0].warmup.steps = []; },
    "Übungs-ID doppelt": (plan) => { kniebeuge(plan).id = "sprungblock"; },
    "ID einer entfernten Übung": (plan) => { kniebeuge(plan).id = "alte-uebung"; },
    "ID mit unerlaubten Zeichen": (plan) => { kniebeuge(plan).id = "Knie Beuge"; },
    "Vorgabe fehlt in einer Phase": (plan) => { delete kniebeuge(plan).phaseProgression.phase2; },
    "unbekanntes Erfassungsfeld": (plan) => { kniebeuge(plan).log.fields = ["distance"]; },
    "Gewicht und Zusatzlast zugleich": (plan) => { kniebeuge(plan).log.fields = ["weight", "addedWeight"]; },
    "Schrittweite 0": (plan) => { kniebeuge(plan).log.step = 0; },
    "Kennzahlen als Text": (plan) => { plan.metrics = "Text"; }
  };
  for (const [name, breakPlan] of Object.entries(mistakes)) {
    test(`abgelehnt: ${name}`, () => {
      const plan = testPlan();
      breakPlan(plan);
      const { error } = validatePlan(plan);
      assert.ok(error, "Der Plan wurde angenommen.");
      assert.doesNotMatch(error, /undefined|\[object/);
    });
  }

  test("abgelehnt: Sicherung statt Plandatei, mit Hinweis auf „Wiederherstellen“", () => {
    assert.match(parsePlanFile(JSON.stringify(testLog())).error, /Wiederherstellen/);
  });

  test("Vergleich mit dem Protokoll: nur fehlende Übungen mit Einträgen und andere Titel fallen auf", () => {
    const log = testLog([{ date: "2027-01-11", entries: { kniebeuge: { target: "", power: "ok" } } }]);
    const { plan: current } = validatePlan(testPlan());
    const compare = (change) => {
      const raw = testPlan();
      change(raw);
      return compareWithLog(validatePlan(raw).plan, current, log);
    };
    assert.equal(compare(() => {}), null);
    assert.equal(compare((plan) => { plan.workouts[1].exercises.pop(); }), null, "Übung ohne Einträge");
    assert.equal(compare((plan) => {
      plan.workouts[1].exercises.shift();
      plan.retiredExercises.push({ id: "kniebeuge", name: "Kniebeuge" });
    }), null, "ordentlich entfernte Übung");
    assert.deepEqual(compare((plan) => { plan.workouts[1].exercises.shift(); }).missing,
      [{ id: "kniebeuge", name: "Kniebeuge", sessions: 1 }]);
    assert.deepEqual(compare((plan) => { plan.title = "Anderer"; }).titleChange, { from: "Testplan", to: "Anderer" });
  });
});

describe("Kalender", () => {
  const { plan } = validatePlan(testPlan());

  test("Startwert der Woche aus dem Startdatum, begrenzt auf den Plan", () => {
    const week = (start, ...day) => initialWeek(start, 8, new Date(...day));
    assert.equal(week("2027-01-04", 2027, 0, 1), 1, "vor dem Start");
    assert.equal(week("2027-01-04", 2027, 0, 10, 23, 59), 1);
    assert.equal(week("2027-01-04", 2027, 0, 11), 2);
    assert.equal(week("2027-01-04", 2027, 11, 1), 8, "nach dem Ende");
    assert.equal(week(undefined, 2027, 0, 11), 1, "ohne Startdatum");
  });

  test("Phase zur Woche und heutige bzw. nächste Einheit", () => {
    assert.deepEqual([1, 4, 5, 8].map((week) => phaseForWeek(plan.phases, week).id), ["phase1", "phase1", "phase2", "phase2"]);
    // Montag, Dienstag, Donnerstag, Sonntag
    assert.deepEqual([18, 19, 21, 24].map((day) => nextWorkout(plan.workouts, new Date(2027, 0, day)).id), ["e1", "e2", "e2", "e1"]);
  });
});

describe("Eintrag", () => {
  test("Eingaben werden bereinigt, leere Werte weggelassen", () => {
    assert.deepEqual(validateEntry({ reps: "10", weight: "82,5", seconds: "", power: "strong", note: "  gut " }),
      { reps: 10, weight: 82.5, power: "strong", note: "gut" });
    assert.deepEqual(validateEntry({ reps: "", weight: "0", power: "unbekannt", note: " " }), { power: "ok" });
    assert.equal(validateEntry({ note: "x".repeat(300) }).note.length, 200);
  });

  for (const raw of [{ reps: "10,5" }, { reps: "101" }, { weight: "abc" }, { weight: "-5" }, { weight: "1000" },
    { seconds: "12,5" }, { seconds: "0" }, { seconds: "3601" }]) {
    test(`ungültig: ${JSON.stringify(raw)}`, () => assert.equal(validateEntry(raw), null));
  }

  test("Training über Mitternacht wird bis zu 6 Stunden fortgesetzt", (t) => {
    const log = testLog([{ date: "2027-01-18", updatedAt: "2027-01-18T22:30:00.000Z", entries: {} }]);
    const next = { date: "2027-01-19", phase: "phase1" };
    t.after(() => mock.timers.reset());
    mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-18T23:30:00.000Z") });
    assert.equal(currentSession(log, "e1", next, true).date, "2027-01-18");
    assert.equal(currentSession(log, "e2", next), null, "andere Einheit");
    mock.timers.setTime(Date.parse("2027-01-19T05:00:00.000Z"));
    assert.equal(currentSession(log, "e1", next, true).date, "2027-01-19");
  });
});

test("Sollwert der Wdh. aus der Vorgabe", () => {
  const expected = {
    "3×10–12": "10–12", "4×8": "8", "3x8-10/Seite": "8–10", "4×3–5 mit Zusatzlast": "3–5",
    "3×15–20 s + 3 Wdh./Seite": "3", "3×30 s": undefined, "4×20 m": undefined, "50 Kontakte": undefined
  };
  for (const [progression, text] of Object.entries(expected)) {
    assert.equal(repsTarget(progression)?.text, text, progression);
  }
  assert.equal(repsTarget("3×10–12").low, 10);
});

// Beispiele aus docs/datenformate.md, B5a
test("Leistungswert je Art der Übung", () => {
  const score = (fields, entry, bodyWeight) => performanceScore(entry, { fields }, bodyWeight);
  const near = (actual, expected) => assert.ok(Math.abs(actual.value - expected) < 0.05, `${actual.value} statt ${expected}`);
  near(score(["reps", "weight"], { reps: 8, weight: 60 }), 76);
  near(score(["reps", "seconds"], { reps: 4, seconds: 30 }), 42);
  near(score(["reps", "addedWeight"], { reps: 5, weight: 5 }), 7.3);
  near(score(["reps", "addedWeight"], { reps: 5 }, 90), 5);
  assert.ok(score([], { power: "strong" }).value > score([], { power: "ok" }).value);
  const estimated = score(["reps", "weight"], { weight: 60, target: "3×8–10" });
  near(estimated, 76);
  assert.equal(estimated.estimated, true, "ohne Wdh. mit dem unteren Sollwert geschätzt");
  assert.equal(score(["reps", "weight"], { reps: 8 }), null, "ohne Gewicht kein Wert");
});

describe("Sicherung", () => {
  const session = (updatedAt, weight) => ({ date: "2027-01-11", updatedAt, entries: { kniebeuge: { target: "", power: "ok", weight } } });

  for (const schema of [1, 2, 3, 4]) {
    test(`Format ${schema} wird eingelesen, kein Training geht verloren`, () => {
      const entry = schema === 1
        ? { target: "3×8", sets: [{ reps: 8, weight: 50 }, { reps: 6, weight: 60 }] }
        : { target: "3×8", power: "ok", weight: 60 };
      const { doc } = parseImport(JSON.stringify(testLog([{ date: "2027-01-11", entries: { kniebeuge: entry } }], { schema })));
      assert.equal(doc.schema, 4);
      assert.deepEqual(doc.sessions["2027-01-11_e1"].entries, { kniebeuge: { target: "3×8", power: "ok", weight: 60 } });
    });
  }

  test("abgelehnt: kein Protokoll, neueres Format, unvollständiges Training", () => {
    for (const content of [testPlan(), testLog([], { schema: 99 }), testLog([{ date: "gestern", entries: {} }])]) {
      assert.ok(parseImport(JSON.stringify(content)).error);
    }
    assert.ok(parseImport("kein JSON").error);
  });

  test("Zusammenführen: je Training gewinnt der neuere Stand", () => {
    const merged = (deviceTime, fileTime) => {
      const log = testLog([session(deviceTime, 50)]);
      const { added, updated, unchanged } = mergeLog(log, testLog([session(fileTime, 60)]));
      return [added, updated, unchanged, log.sessions["2027-01-11_e1"].entries.kniebeuge.weight];
    };
    assert.deepEqual(merged("2027-01-11T10:00:00.000Z", "2027-01-11T11:00:00.000Z"), [0, 1, 0, 60]);
    assert.deepEqual(merged("2027-01-11T11:00:00.000Z", "2027-01-11T10:00:00.000Z"), [0, 0, 1, 50]);
  });

  test("Zusammenführen: die zuletzt vom Nutzer eingestellte Woche gilt", () => {
    const week = (device, file) => {
      const log = testLog([], { currentWeek: device });
      mergeLog(log, testLog([], { currentWeek: file }));
      return log.currentWeek.number;
    };
    const early = { number: 5, changedAt: "2027-02-01T08:00:00.000Z" };
    const late = { number: 6, changedAt: "2027-02-08T08:00:00.000Z" };
    const startValue = { number: 1, changedAt: null };
    assert.equal(week(early, late), 6);
    assert.equal(week(late, early), 6);
    assert.equal(week(startValue, early), 5);
    assert.equal(week(early, startValue), 5);
    assert.equal(week(early, null), 5);
  });
});
