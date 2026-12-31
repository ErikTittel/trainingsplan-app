// Ebene 3 – die ganze App im echten Browser, aus Sicht des Nutzers (SPEC.md).
// Geprüft werden nur sichtbare Texte, Beschriftungen und gespeicherte Daten – keine IDs, Klassen
// oder Module. Diese Tests müssen ein Refactoring unverändert überstehen.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { LOG_KEY, PLAN_KEY, openApp } from "./hilfen/app.js";
import { ROOT, startBrowser } from "./hilfen/browser.js";
import { testLog, testPlan } from "./hilfen/testplan.js";

let browser;
before(async () => { browser = await startBrowser(); });
after(async () => { await browser?.close(); });

// Speicher eines Geräts, auf dem der Testplan schon geladen ist
const withPlan = (log) => ({
  [PLAN_KEY]: { loadedAt: "2027-01-04T08:00:00.000Z", plan: testPlan() },
  ...(log ? { [LOG_KEY]: log } : {})
});

const earlierTraining = () => testLog([{
  date: "2027-01-11", week: 2, entries: { kniebeuge: { target: "3×8–10", power: "ok", reps: 9, weight: 60, note: "Box tief" } }
}]);

// Alle Texte eines Plans, die die App anzeigen soll (ohne Kennungen, Datum und Schreibweisen, die
// die App für die Anzeige umformt)
function planTexts(value, key = "") {
  if (["id", "day", "created", "startDate", "tempo", "retiredExercises"].includes(key)) return [];
  if (typeof value === "string") return [value];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([name, child]) => planTexts(child, name === "log" ? "id" : Array.isArray(value) ? key : name));
}

describe("Plan", () => {
  test("erster Start: Ladeansicht, Fehler verständlich, danach sofort die heutige Einheit", async (t) => {
    const app = await openApp(t, browser);
    await app.sees("Noch kein Plan geladen", "Plan mit KI erstellen");
    await app.seesNot("Aufwärmen", "Sicherheit zuerst");
    assert.equal(await app.stored(LOG_KEY), null, "ohne Plan wird nichts ins Protokoll geschrieben");

    await app.chooseFile("Plan laden", "kein JSON");
    await app.sees("keine gültige Plandatei");
    await app.sees("Noch kein Plan geladen");

    await app.chooseFile("Plan laden", testPlan());
    await app.sees("Testplan", "Woche 3 von 8", "Phase 1", "Einheit 1 – Kraft", "Heute", "0 / 3", "Aufwärmen · 8 Min");
    await app.seesNot("Noch kein Plan geladen", "Plan mit KI erstellen");
    assert.deepEqual((await app.stored(PLAN_KEY)).plan, testPlan(), "der Plan wird unverändert gespeichert");

    await app.reopen();
    await app.sees("Testplan", "Woche 3 von 8");
  });

  test("alle Inhalte des Plans sind in der App zu lesen", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Sicherheit zuerst", "Plan & Progression");
    let shown = await app.text();
    for (const day of ["Montag", "Donnerstag"]) {
      for (const phase of ["Phase 1", "Phase 2"]) {
        await app.click(day, phase);
        shown += await app.text();
      }
    }
    assert.deepEqual(planTexts(testPlan()).filter((text) => !shown.includes(text)), []);
    assert.match(shown, /↓3 · 1 · ↑1/);
    assert.match(shown, /↓2 · 1 · ↑X/);
  });

  test("Planwechsel: Rückfrage bei fehlender Übung mit Einträgen, Einträge bleiben, Rückweg möglich", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan(earlierTraining()) });
    const otherPlan = testPlan();
    otherPlan.title = "Neuer Plan";
    otherPlan.workouts[1].exercises.shift(); // Kniebeuge
    await app.click("Mein Plan");

    app.confirmAnswer = false;
    await app.chooseFile("Plan laden", otherPlan);
    assert.match(await app.confirmText(), /Neuer Plan[^]*Testplan[^]*Kniebeuge \(1 Training\)/);
    assert.equal((await app.stored(PLAN_KEY)).plan.title, "Testplan", "Abbrechen ändert nichts");

    app.confirmAnswer = true;
    await app.chooseFile("Plan laden", otherPlan);
    await app.sees("Plan „Neuer Plan“ geladen.", "0 / 2");
    assert.deepEqual((await app.stored(LOG_KEY)).sessions, earlierTraining().sessions);

    await app.click("Vorherigen Plan wiederherstellen");
    await app.sees("Plan „Testplan“ wiederhergestellt.", "0 / 3", "9 Wdh. · 60 kg");
  });

  test("ungültiger gespeicherter Plan: Ladeansicht mit Grund, nichts geht verloren", async (t) => {
    const broken = testPlan();
    broken.workouts[1].exercises[1].id = "kniebeuge";
    const storage = { ...withPlan(earlierTraining()), [PLAN_KEY]: { loadedAt: null, plan: broken } };
    const app = await openApp(t, browser, { storage });
    await app.sees("Der gespeicherte Plan ist ungültig", "Plan laden");
    assert.deepEqual((await app.stored("trainingsplan.plan.defekt")).plan, broken);
    assert.deepEqual(await app.stored(LOG_KEY), earlierTraining());
  });

  test("Beispielplan: jede Einheit und Übung passt auf 320 px und zeigt keine Platzhalter", async (t) => {
    const plan = JSON.parse(await readFile(join(ROOT, "beispielplan.json"), "utf8"));
    const app = await openApp(t, browser, { width: 320 });
    await app.chooseFile("Plan laden", plan);
    const check = async () => {
      assert.doesNotMatch(await app.text(), /undefined|null|NaN|\[object/);
      assert.equal(await app.run(() => document.documentElement.scrollWidth > 320), false, "Querscrollen");
    };
    await app.click("Sicherheit zuerst", "Plan & Progression");
    const weekdays = { Mo: "Montag", Di: "Dienstag", Mi: "Mittwoch", Do: "Donnerstag", Fr: "Freitag", Sa: "Samstag", So: "Sonntag" };
    for (const workout of plan.workouts) {
      for (const phase of plan.periodization.phases.keys()) {
        await app.click(weekdays[workout.day], `Phase ${phase + 1}`);
        await check();
      }
      await app.click("Aufwärmen");
      for (const exercise of workout.exercises) {
        await app.click("Nächste Übung");
        await app.sees(exercise.name);
        await check();
        await app.click("Leistung eintragen");
        await check();
        await app.click("Zurück");
      }
      await app.click("Training verlassen");
    }
  });
});

describe("Training", () => {
  test("ganze Einheit erfassen", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Aufwärmen");
    await app.sees("Aufwärmen · 8 Min", "Hüftkreisen");
    await app.click("Weiter →");
    await app.sees("1 / 3", "Kniebeuge", "3×8–10", "noch kein Eintrag");
    await app.click("Leistung eintragen");
    await app.sees("Noch nicht erfasst", "Soll 8–10");
    assert.equal((await app.stored(LOG_KEY)).sessions["2027-01-18_e1"], undefined, "Öffnen allein speichert nichts");

    await app.type("Gewicht", "80");
    await app.enter();
    await app.sees("✓ Heute erfasst", "8 Wdh. · 80 kg 🙂", "Ist 8");
    await app.click("Gewicht in Kilogramm erhöhen", "Wiederholungen pro Satz erhöhen", "Power stark");
    await app.sees("9 Wdh. · 82,5 kg 💪");
    // Noch nicht mit Enter übernommen: „Weiter“ darf die Eingabe nicht verlieren
    await app.type("Kommentar", "Straps, gut");
    await app.click("Weiter →");

    await app.sees("2 / 3", "Klimmzug");
    await app.click("Leistung eintragen", "Power ok", "Weiter →");
    await app.sees("3 / 3", "Plank");
    await app.click("Leistung eintragen", "Zeit in Sekunden erhöhen", "Power schwach", "Training abschließen ✓");
    await app.sees("3 / 3", "Einheit 1 – Kraft", "9 Wdh. · 82,5 kg 💪", "„Straps, gut“", "5 Wdh. 🙂", "30 s 🥵");

    const { updatedAt, ...session } = (await app.stored(LOG_KEY)).sessions["2027-01-18_e1"];
    assert.ok(updatedAt.startsWith("2027-01-18T09:"));
    assert.deepEqual(session, {
      id: "2027-01-18_e1", date: "2027-01-18", workoutId: "e1",
      planStart: "2027-01-04", week: 3, phase: "phase1", deload: false,
      entries: {
        kniebeuge: { target: "3×8–10", reps: 9, weight: 82.5, power: "strong", note: "Straps, gut" },
        klimmzug: { target: "3×5", reps: 5, power: "ok" },
        plank: { target: "3×30 s", seconds: 30, power: "weak" }
      }
    });
  });

  test("Antippen von Aufwärmen oder Übung startet dort das Training", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.tap("Hüftkreisen");
    await app.sees("Aufwärmen · 8 Min", "Weiter →");
    await app.click("Training verlassen");

    // Auch neben dem Namen, z. B. auf der Vorgabe; jede Übung ist direkt erreichbar
    await app.tap("3×30 s");
    await app.sees("3 / 3", "Plank", "Leistung eintragen");
    await app.click("Zurück");
    await app.sees("2 / 3", "Klimmzug");
    await app.click("Training verlassen");

    // Hinweis und Pfeil klappen nur auf bzw. zu
    await app.tap("Ablagen im Rack einstellen");
    await app.click("Aufwärmschritte");
    await app.seesNot("Hüftkreisen", "Leistung eintragen", "Weiter →");
    await app.reopen();
    await app.sees("Aufwärmen · 8 Min", "0 / 3");
    await app.seesNot("Hüftkreisen");
    await app.click("Aufwärmschritte");
    await app.sees("Hüftkreisen");
  });

  test("ungültige Zahl wird gemeldet und nicht gespeichert", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Kniebeuge", "Leistung eintragen");
    await app.type("Gewicht", "abc");
    await app.click("Weiter →");
    await app.sees("Bitte eine gültige Zahl eingeben.", "1 / 3", "Noch nicht erfasst");
    await app.click("Power stark");
    assert.equal(await app.isPressed("Power stark"), false);
    assert.deepEqual((await app.stored(LOG_KEY)).sessions, {});

    // Die nicht gespeicherte Stufe „stark“ gilt auch nach der Korrektur nicht
    await app.type("Gewicht", "80");
    await app.enter();
    await app.sees("8 Wdh. · 80 kg 🙂");
    await app.seesNot("Bitte eine gültige Zahl eingeben.");
  });

  test("Eintrag löschen und rückgängig machen", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Kniebeuge", "Leistung eintragen");
    await app.type("Gewicht", "80");
    await app.enter();
    await app.sees("✓ Heute erfasst");
    const { entries } = (await app.stored(LOG_KEY)).sessions["2027-01-18_e1"];

    await app.click("Eintrag löschen");
    await app.sees("Eintrag gelöscht", "Noch nicht erfasst");
    assert.deepEqual((await app.stored(LOG_KEY)).sessions, {});
    await app.click("Rückgängig");
    await app.sees("✓ Heute erfasst", "8 Wdh. · 80 kg");
    assert.deepEqual((await app.stored(LOG_KEY)).sessions["2027-01-18_e1"].entries, entries);
  });

  test("nächstes Training: letzte Werte vorbelegt, Historie vergleicht", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan(earlierTraining()) });
    await app.sees("9 Wdh. · 60 kg 🙂", "„Box tief“", "0 / 3");
    await app.click("Kniebeuge");
    await app.sees("Letztes Mal (W2 · 11.01.) 9 Wdh. · 60 kg 🙂 „Box tief“");
    await app.click("Leistung eintragen");
    assert.equal(await app.value("Gewicht"), "60");
    assert.equal(await app.value("Wiederholungen pro Satz"), "9");
    assert.equal(await app.value("Kommentar"), "", "der alte Kommentar wird nicht übernommen");
    await app.click("Gewicht in Kilogramm erhöhen", "Historie Kniebeuge");
    // 60 × (1 + 9/30) = 78; 62,5 × 1,3 = 81,25
    await app.sees("Zuletzt 81 kg", "Bestwert 81 kg", "Seit Beginn +4 %", "W2 · 11.01.", "W3 · 18.01.");
    await app.click("Historie schließen");
    await app.seesNot("Alle Trainings");
  });

  test("Sicherheitsregeln sind auch im Trainingsmodus erreichbar", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Aufwärmen", "Sicherheitsregeln");
    await app.sees("Schmerzregel", "Bei Schmerz aufhören.", "Last senken");
  });

  test("Drehen ins Querformat und zurück: Übung und Eingabe bleiben, Knöpfe reagieren", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Kniebeuge");
    await app.rotate(true);
    await app.rotate(false);
    await app.tap("Leistung eintragen");
    await app.type("Gewicht in Kilogramm", "80");
    await app.rotate(true);
    await app.rotate(false);
    assert.equal(await app.value("Gewicht in Kilogramm"), "80");
    await app.tap("Weiter →");
    await app.sees("2 / 3", "Klimmzug", "Leistung eintragen");
    await app.tap("✕");
    await app.sees("1 / 3", "Einheit 1 – Kraft");
  });

  test("am selben Tag geht es an gleicher Stelle weiter, am nächsten Tag mit der Übersicht", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan() });
    await app.click("Kniebeuge", "Leistung eintragen", "Power ok");
    await app.sees("✓ Heute erfasst");
    await app.reopen("2027-01-18T11:00:00+01:00");
    await app.sees("1 / 3", "Kniebeuge", "✓ Heute erfasst");
    await app.click("Training verlassen");
    await app.sees("1 / 3", "Einheit 1 – Kraft");

    await app.reopen("2027-01-19T10:00:00+01:00");
    await app.sees("Einheit 2 – Sprung", "Donnerstag · nächste Einheit", "0 / 1", "Aufwärmen · 5 Min");
  });
});

test("Woche einstellen: Phase folgt, Grenzen gesperrt, bleibt dauerhaft und steht im Training", async (t) => {
  const app = await openApp(t, browser, { storage: withPlan() });
  await app.click("Woche 4 starten");
  await app.sees("Woche 4 von 8", "Phase 1 · Entlastungswoche", "3×8–10");
  await app.click("Kniebeuge", "Leistung eintragen", "Power ok", "Training verlassen");
  await app.click("Woche 5 starten");
  await app.sees("Woche 5 von 8", "Phase 2", "4×5");
  const session = (await app.stored(LOG_KEY)).sessions["2027-01-18_e1"];
  assert.deepEqual([session.week, session.deload, session.phase], [4, true, "phase1"]);

  await app.reopen("2027-01-25T10:00:00+01:00");
  await app.sees("Woche 5 von 8");
  await app.click("Woche 6 starten", "Woche 7 starten", "Woche 8 starten");
  await app.sees("Woche 8 von 8");
  assert.equal(await app.isEnabled("Woche weiter"), false);
  await app.click(...[7, 6, 5, 4, 3, 2, 1].map((week) => `Zurück zu Woche ${week}`));
  await app.sees("Woche 1 von 8", "Phase 1");
  assert.equal(await app.isEnabled("Woche zurück"), false);
});

describe("Daten des Nutzers", () => {
  test("Sichern und auf einem neuen Gerät wiederherstellen", async (t) => {
    const log = { ...earlierTraining(), currentWeek: { number: 6, changedAt: "2027-01-12T08:00:00.000Z" } };
    const oldDevice = await openApp(t, browser, { storage: withPlan(log) });
    await oldDevice.click("Protokoll sichern");
    await oldDevice.sees("1 Training gespeichert · noch nie gesichert");
    const backup = await oldDevice.download("Sichern", ".json");
    assert.equal(backup.filename, "trainingsprotokoll-2027-01-18.json");
    const content = JSON.parse(backup.text);
    assert.deepEqual([content.schema, content.sessions, content.plan], [4, log.sessions, testPlan()]);
    await oldDevice.sees("zuletzt gesichert am 18.01.2027");

    const newDevice = await openApp(t, browser);
    await newDevice.click("Protokoll sichern");
    await newDevice.chooseFile("Wiederherstellen", backup.text);
    await newDevice.sees("1 neu, 0 aktualisiert, 0 unverändert", "Woche 6 von 8", "Testplan", "9 Wdh. · 60 kg");
    assert.deepEqual((await newDevice.stored(LOG_KEY)).sessions, log.sessions);
    assert.deepEqual((await newDevice.stored(PLAN_KEY)).plan, testPlan());

    await newDevice.chooseFile("Wiederherstellen", testPlan());
    await newDevice.sees("keine Sicherung", "unverändert");
  });

  test("Protokoll im ältesten Format wird umgewandelt und angezeigt", async (t) => {
    const old = {
      app: "trainingsplan-log", schema: 1, updatedAt: null, lastExportAt: null,
      sessions: testLog([{
        date: "2027-01-11", week: 2,
        entries: { kniebeuge: { target: "3×8", sets: [{ reps: 8, weight: 55 }, { reps: 6, weight: 60 }], note: "alt" } }
      }]).sessions
    };
    const app = await openApp(t, browser, { storage: withPlan(old) });
    await app.sees("60 kg 🙂", "„alt“");
    assert.equal((await app.stored(LOG_KEY)).schema, 4);
    assert.deepEqual(await app.stored("trainingsplan.log.backup"), old);
  });

  test("Protokoll einer neueren App-Version wird nie überschrieben", async (t) => {
    const newer = testLog([], { schema: 99 });
    const app = await openApp(t, browser, { storage: withPlan(newer) });
    await app.sees("neueren App-Version", "Aufwärmen · 8 Min");
    await app.click("Woche 4 starten", "Kniebeuge", "Leistung eintragen", "Power ok");
    await app.sees("neueren App-Version", "Noch nicht erfasst");
    assert.deepEqual(await app.stored(LOG_KEY), newer);
  });

  test("Speicher voll: sichtbare Meldung, gespeicherter Stand bleibt", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan(earlierTraining()) });
    const before = await app.stored(LOG_KEY);
    await app.click("Kniebeuge", "Leistung eintragen");
    await app.run(() => { Storage.prototype.setItem = () => { throw new Error("voll"); }; });
    await app.click("Power stark");
    await app.sees("konnte nicht gespeichert werden", "Noch nicht erfasst");
    assert.deepEqual(await app.stored(LOG_KEY), before);
    await app.click("Zurück");
    await app.sees("Leistung eintragen"); // nicht „Leistung ändern“: Anzeige und Speicher stimmen überein
  });

  test("Für KI kopieren: Anweisung, Anleitung, Plan und Leistungsdaten", async (t) => {
    const app = await openApp(t, browser, { storage: withPlan(earlierTraining()) });
    await app.click("Mit KI optimieren");
    await app.type("Zusätzliche Anweisungen", "Knie schonen");
    await app.click("Für KI kopieren");
    await app.sees("Kopiert.");
    const text = await app.clipboard();
    for (const part of ["Woche 3 von 8", "Knie schonen", "Auftrag: Plan optimieren"]) assert.ok(text.includes(part), part);
    const [plan, performance] = [...text.matchAll(/^```json\n([^]*?)\n```$/gm)].slice(-2).map((match) => JSON.parse(match[1]));
    assert.deepEqual(plan, testPlan());
    assert.deepEqual(performance.sessions, Object.values(earlierTraining().sessions));
  });

  test("Plan mit KI erstellen: Auftrag mit Beispielplan, ohne Protokolldaten", async (t) => {
    const app = await openApp(t, browser, { storage: { [LOG_KEY]: earlierTraining() } });
    await app.click("Plan mit KI erstellen", "Für KI kopieren");
    await app.sees("Kopiert.");
    const text = await app.clipboard();
    const example = await readFile(join(ROOT, "beispielplan.json"), "utf8");
    assert.ok(text.includes("Auftrag: Neuen Plan erstellen"));
    assert.ok(text.replaceAll("\r", "").includes(example.replaceAll("\r", "").trim()));
    assert.ok(!text.includes("Box tief"));
  });
});

test("offline: App startet nach dem ersten Laden ohne Netz und speichert", async (t) => {
  const app = await openApp(t, browser, { storage: withPlan() });
  await app.goOffline();
  await app.reopen();
  await app.sees("Testplan", "Woche 3 von 8");
  await app.click("Kniebeuge", "Leistung eintragen", "Power ok");
  await app.sees("✓ Heute erfasst");
  await app.reopen();
  await app.sees("✓ Heute erfasst");
});
