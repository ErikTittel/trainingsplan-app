// Leistungswert: fasst einen Protokolleintrag (Gewicht, Wdh., Zeit) zu einer einzigen Zahl zusammen,
// damit sich Trainings einer Übung vergleichen lassen. Rein rechnerisch – kein DOM, nichts davon
// wird gespeichert. Regeln: docs/datenformate.md, B5a.

import { POWER_LEVELS } from "./log.js";
import { repsTarget } from "./format.js";

// Epley-Formel: geschätzte Maximalkraft = Gewicht × (1 + Wdh. / 30)
const EPLEY_REPS = 30;
// So viele Sekunden Belastung zählen wie eine Wiederholung
const SECONDS_PER_REP = 3;
// Ersatzwert für das Körpergewicht (kg), wenn der Plan keines nennt (athlete.bodyWeightKg). Damit wird
// Zusatzlast in Wdh. bzw. Sekunden umgerechnet.
export const FALLBACK_BODY_WEIGHT_KG = 75;

// Welche Art Leistungswert hat die Übung? Hängt nur von den Feldern laut Plan ab (log.fields), damit
// alle Trainings einer Übung dieselbe Einheit haben:
//   "load" (kg) | "seconds" (s) | "reps" (Wdh.) | "power" (nur Power erfasst)
export function performanceKind(logSpec) {
  const { fields } = logSpec;
  if (fields.includes("weight")) return "load";
  if (fields.includes("seconds")) return "seconds";
  if (fields.includes("reps")) return "reps";
  return fields.includes("addedWeight") ? "load" : "power";
}

// Leistungswert eines Eintrags: { value, estimated } oder null, wenn Angaben fehlen.
// estimated = die Wdh. wurden nicht erfasst; gerechnet wird mit der unteren Soll-Grenze der Vorgabe,
// die beim Training galt (entry.target).
export function performanceScore(entry, logSpec, bodyWeightKg = FALLBACK_BODY_WEIGHT_KG) {
  const kind = performanceKind(logSpec);
  if (kind === "power") return { value: POWER_LEVELS.indexOf(entry.power), estimated: false };

  const { fields } = logSpec;
  let reps = 0;
  let estimated = false;
  if (fields.includes("reps")) {
    estimated = entry.reps === undefined;
    reps = entry.reps ?? repsTarget(entry.target)?.low;
    if (reps === undefined) return null;
  }
  if (fields.includes("seconds")) {
    if (entry.seconds === undefined) return null;
    reps += entry.seconds / SECONDS_PER_REP;
  }

  if (kind === "load") {
    if (entry.weight === undefined) return null;
    return { value: entry.weight * (1 + reps / EPLEY_REPS), estimated };
  }
  // Körpergewicht: Wie viele Wdh. ohne Zusatzlast wären nach Epley gleich schwer?
  const loadFactor = (bodyWeightKg + (entry.weight ?? 0)) / bodyWeightKg;
  const equalReps = EPLEY_REPS * (loadFactor * (1 + reps / EPLEY_REPS) - 1);
  return { value: kind === "seconds" ? equalReps * SECONDS_PER_REP : equalReps, estimated };
}

// Auswertung aller Trainings einer Übung. history: Ergebnis von exerciseHistory (log.js), älteste
// zuerst; bodyWeightKg: Körpergewicht laut Plan (undefined = Ersatzwert). Ergebnis:
//   items  – [{ session, entry, score }] in derselben Reihenfolge (score ggf. null)
//   latest – jüngstes Training mit Leistungswert (oder null)
//   best   – höchster Leistungswert, bei Gleichstand der jüngste (oder null)
//   change – Veränderung vom ersten zum jüngsten Wert in Prozent (null bei weniger als 2 Werten)
export function summarizePerformance(history, logSpec, bodyWeightKg) {
  const items = history.map((item) => ({ ...item, score: performanceScore(item.entry, logSpec, bodyWeightKg) }));
  const scored = items.filter((item) => item.score);
  const latest = scored.at(-1) ?? null;
  let best = null;
  for (const item of scored) {
    if (!best || item.score.value >= best.score.value) best = item;
  }
  const first = scored[0]?.score.value;
  const change = scored.length > 1 && first > 0 ? (latest.score.value / first - 1) * 100 : null;
  return { kind: performanceKind(logSpec), items, latest, best, change };
}
