// Oberfläche: Übungskarte der Übersicht. Antippen öffnet die Übung im Trainingsmodus (ui-training.js);
// erfasst wird nur dort.
// Fester Aufbau: Name → Kennzahlenzeile (Vorgabe, Tempo, RPE, Pause) → Zweck, Ablauf, Hinweis.
// Leere Angaben werden weggelassen.
// Gibt es zur Übung schon einen Eintrag, stehen Wdh., Gewicht/Zeit und Power hinter dem Namen und der
// Kommentar hinter dem Zweck (immer der jüngste Eintrag, heute oder vom letzten Training).

import { makeButton, makeElement } from "./dom.js";
import { abbreviate, formatEntry, formatTempo, trainingDetail } from "./format.js";

// options:
//   phaseId    – gewählte Phase
//   info       – Protokollstand der Übung { today, latest } (siehe app.js)
//   totalWeeks – Länge des Plans
//   onOpen     – Rückruf beim Antippen der Karte
export function renderExerciseCard(exercise, options) {
  const tempo = formatTempo(exercise.tempo[options.phaseId]);
  const card = makeElement("article", "exercise-card");
  card.dataset.exerciseId = exercise.id;
  const number = makeElement("span", "exercise-number");
  number.append(exercise.number, makeElement("span", "log-state"));

  const body = makeElement("div", "exercise-body");
  // Der Knopf nimmt Antippen auf der ganzen Karte an (style.css), außer auf dem Hinweis.
  const titleElement = makeButton("exercise-title", exercise.name);
  titleElement.append(makeElement("span", "exercise-log"));
  titleElement.addEventListener("click", () => options.onOpen());
  body.append(titleElement);

  const metrics = makeElement("div", "metric-row");
  metrics.append(
    makeElement("span", "metric metric-main", abbreviate(exercise.phaseProgression[options.phaseId]))
  );
  if (tempo.short) {
    const tempoMetric = makeElement("span", "metric", tempo.short);
    tempoMetric.setAttribute("aria-label", tempo.long);
    metrics.append(tempoMetric);
  }
  if (exercise.rpe) metrics.append(makeElement("span", "metric", `RPE ${exercise.rpe}`));
  if (exercise.rest) metrics.append(makeElement("span", "metric", `P ${exercise.rest}`));
  body.append(metrics);

  const purpose = makeElement("p", "exercise-purpose", exercise.why || "");
  purpose.append(makeElement("span", "exercise-note"));
  body.append(purpose);

  const instructions = exercise.instructions[options.phaseId];
  if (instructions.length) {
    const list = makeElement("ul", "instruction-list");
    for (const item of instructions) list.append(makeElement("li", "", item));
    body.append(list);
  }
  // Langer Hinweis: eingeklappt nur die erste Zeile, Antippen zeigt den ganzen Text
  // (SPEC.md, Übungskarte: Ausnahme für Hinweistexte).
  if (exercise.instructionsNote) {
    const note = makeElement("details", "instruction-note");
    const summary = makeElement("summary");
    const text = makeElement("span", "instruction-note-text");
    text.append(makeElement("span", "instruction-note-label", "Hinweis"), exercise.instructionsNote);
    summary.append(text);
    note.append(summary);
    body.append(note);
  }

  card.append(number, body);
  updateCardSummary(card, exercise, options.info, options.totalWeeks);
  return card;
}

// Aktualisiert die Protokollangaben einer Karte (hinter Name und Zweck, Kennzeichen am
// Nummernfeld), ohne sie neu aufzubauen.
export function updateCardSummary(card, exercise, info, totalWeeks) {
  const { today, latest } = info;

  const summary = card.querySelector(".exercise-log");
  const note = card.querySelector(".exercise-note");
  if (latest) {
    const formatted = formatEntry(latest.entry, exercise.log);
    summary.textContent = ` ${formatted.text}`;
    const when = today ? "heute" : `zuletzt ${trainingDetail(latest.session, totalWeeks)}`;
    summary.setAttribute("aria-label", `Protokoll ${when}: ${formatted.spoken}`);
  } else {
    summary.textContent = "";
    summary.removeAttribute("aria-label");
  }
  summary.hidden = !latest;
  const noteText = latest?.entry.note ?? "";
  note.textContent = noteText ? ` „${noteText}“` : "";
  note.hidden = !noteText;
  const purpose = card.querySelector(".exercise-purpose");
  purpose.hidden = !exercise.why && !noteText;

  const state = card.querySelector(".log-state");
  state.textContent = today ? "✓" : "";
  if (today) {
    state.setAttribute("role", "img");
    state.setAttribute("aria-label", "heute erfasst");
  } else {
    state.removeAttribute("role");
    state.removeAttribute("aria-label");
  }
  card.classList.toggle("is-done", Boolean(today));
}
