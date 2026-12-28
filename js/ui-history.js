// Oberfläche: Ansicht „Historie“ einer Übung (Dialog über der Seite).
// Aufbau: Kennzahlen (Zuletzt, Bestwert, Seit Beginn) → Diagramm (ein Punkt je Training) →
// Erklärung des Leistungswerts → Liste aller Trainings (jüngstes zuerst).

import { makeElement, makeSvgElement } from "./dom.js";
import { formatEntry, formatNumber, formatScore, powerDisplay, trainingDetail } from "./format.js";
import { FALLBACK_BODY_WEIGHT_KG } from "./performance.js";

const elements = {
  dialog: document.querySelector("#history-dialog"),
  title: document.querySelector("#history-title"),
  content: document.querySelector("#history-content"),
  close: document.querySelector("#history-close")
};

// Überschrift und Erklärung je Art des Leistungswerts (performanceKind in performance.js)
const KIND_TEXTS = {
  load: {
    title: "Geschätzte Maximalkraft (kg)",
    explanation: "Der Leistungswert verrechnet Gewicht und Wdh. (bzw. Zeit): so viel Gewicht würdest du rechnerisch genau einmal schaffen. Mehr Gewicht oder mehr Wdh. ergeben einen höheren Wert."
  },
  seconds: {
    title: "Leistung in Sekunden",
    explanation: "Der Leistungswert ist die gehaltene Zeit. Wdh. und Zusatzlast werden in Sekunden umgerechnet und erhöhen ihn."
  },
  reps: {
    title: "Leistung in Wdh. ohne Zusatzlast",
    explanation: "Der Leistungswert sind die Wdh. pro Satz. Zusatzlast wird in Wdh. umgerechnet und erhöht ihn."
  },
  power: {
    title: "Power je Training",
    explanation: "Bei dieser Übung werden keine Zahlen erfasst; gezeigt wird deine Power."
  }
};

// Maße des Diagramms in px
const CHART = { slot: 48, top: 30, plot: 120, bottom: 72, radius: 5 };
// Der gezeigte Wertebereich umfasst mindestens diesen Anteil des Höchstwerts, damit kleine
// Schwankungen nicht wie große Sprünge aussehen.
const MIN_RANGE = 0.2;

elements.close.addEventListener("click", () => elements.dialog.close());
// Antippen neben dem Fenster schließt es (Ziel ist dann der Dialog selbst, nicht sein Inhalt).
elements.dialog.addEventListener("click", (event) => {
  if (event.target === elements.dialog) elements.dialog.close();
});

// Womit Zusatzlast umgerechnet wurde – nur bei Übungen mit diesem Feld, die nicht in kg gewertet werden
function bodyWeightText(exercise, kind, bodyWeightKg) {
  if (!exercise.log.fields.includes("addedWeight") || kind === "load") return "";
  return bodyWeightKg === undefined
    ? ` Körpergewicht: ${FALLBACK_BODY_WEIGHT_KG} kg angenommen, der Plan nennt keines.`
    : ` Körpergewicht laut Plan: ${formatNumber(bodyWeightKg)} kg.`;
}

// performance: Ergebnis von summarizePerformance (performance.js)
// bodyWeightKg: Körpergewicht laut Plan (undefined = nicht angegeben)
export function openHistory(exercise, performance, { totalWeeks, bodyWeightKg }) {
  const texts = KIND_TEXTS[performance.kind];
  const scored = performance.items.filter((item) => item.score);
  elements.title.textContent = exercise.name;
  elements.content.replaceChildren();
  elements.dialog.showModal();

  // Erst nach dem Öffnen steht die Breite für das Diagramm fest.
  if (performance.kind !== "power" && performance.latest) {
    elements.content.append(renderTiles(performance, totalWeeks));
  }
  elements.content.append(makeElement("h3", "history-heading", texts.title));
  if (scored.length) {
    const scroller = makeElement("div", "history-chart");
    elements.content.append(scroller);
    scroller.append(renderChart(scored, performance.kind, scroller.clientWidth));
    scroller.scrollLeft = scroller.scrollWidth; // jüngste Trainings zuerst im Bild
    const legend = renderLegend(scored);
    if (legend) elements.content.append(legend);
  } else {
    elements.content.append(makeElement("p", "history-text", "Noch kein Leistungswert berechenbar – dafür fehlen Gewicht, Wdh. oder Zeit."));
  }
  elements.content.append(
    makeElement("p", "history-text", texts.explanation + bodyWeightText(exercise, performance.kind, bodyWeightKg)),
    makeElement("h3", "history-heading", "Alle Trainings"),
    renderList(performance, exercise, totalWeeks)
  );
  elements.content.scrollTop = 0;
}

function renderTiles({ kind, items, latest, best, change }, totalWeeks) {
  const tiles = makeElement("div", "history-tiles");
  const addTile = (label, value, detail) => {
    const tile = makeElement("div", "history-tile");
    tile.append(makeElement("span", "", label), makeElement("strong", "", value), makeElement("span", "", detail));
    tiles.append(tile);
  };
  addTile("Zuletzt", formatScore(latest.score, kind), trainingDetail(latest.session, totalWeeks));
  addTile("Bestwert", formatScore(best.score, kind), trainingDetail(best.session, totalWeeks));
  if (change !== null) {
    const percent = Math.round(change);
    const sign = percent > 0 ? "+" : percent < 0 ? "−" : "±";
    addTile("Seit Beginn", `${sign}${Math.abs(percent)} %`, trainingDetail(items.find((item) => item.score).session, totalWeeks));
  }
  return tiles;
}

// Liniendiagramm: ein Punkt je Training in gleichen Abständen, darüber der Wert, darunter Woche,
// Datum und Power. Passen nicht alle nebeneinander, scrollt nur das Diagramm seitlich.
function renderChart(items, kind, availableWidth) {
  const slot = Math.max(CHART.slot, Math.floor(availableWidth / items.length));
  const width = slot * items.length;
  const height = CHART.top + CHART.plot + CHART.bottom;
  const baseline = CHART.top + CHART.plot + CHART.radius + 5;
  const values = items.map((item) => item.score.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = Math.max(max - min, max * MIN_RANGE) || 1;
  const low = (max + min - range) / 2;
  const points = items.map((item, index) => ({
    ...item,
    x: slot * (index + 0.5),
    y: CHART.top + CHART.plot * (1 - (item.score.value - low) / range)
  }));

  const svg = makeSvgElement("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img" });
  svg.setAttribute("aria-label", `Verlauf über ${items.length} ${items.length === 1 ? "Training" : "Trainings"}; alle Werte stehen in der Liste darunter`);
  for (const { session, x } of points) {
    if (!session.deload) continue;
    svg.append(makeSvgElement("rect", { class: "chart-deload", x: x - slot / 2, y: 0, width: slot, height }));
  }
  svg.append(
    makeSvgElement("line", { class: "chart-axis", x1: 0, x2: width, y1: baseline, y2: baseline }),
    makeSvgElement("polyline", { class: "chart-line", points: points.map(({ x, y }) => `${x},${y}`).join(" ") })
  );
  const addText = (className, x, y, text) => {
    const element = makeSvgElement("text", { class: className, x, y });
    element.textContent = text;
    svg.append(element);
  };
  for (const { session, entry, score, x, y } of points) {
    svg.append(makeSvgElement("circle", {
      class: score.estimated ? "chart-point is-estimated" : "chart-point", cx: x, cy: y, r: CHART.radius
    }));
    const symbol = powerDisplay(entry.power).symbol;
    addText("chart-value", x, y - 12, kind === "power" ? symbol : formatScore({ ...score, estimated: false }, kind, false));
    const [, month, day] = session.date.split("-");
    if (Number.isInteger(session.week)) addText("chart-week", x, baseline + 19, `W${session.week}`);
    addText("chart-date", x, baseline + 36, `${day}.${month}.`);
    if (kind !== "power") addText("chart-date", x, baseline + 56, symbol);
  }
  return svg;
}

// Zeichenerklärung nur für das, was im Diagramm vorkommt (sonst null)
function renderLegend(items) {
  const parts = [];
  if (items.some((item) => item.score.estimated)) {
    parts.push("○ = Wdh. nicht erfasst, mit dem unteren Sollwert gerechnet („ca.“)");
  }
  if (items.some((item) => item.session.deload)) parts.push("grau hinterlegt = Entlastungswoche");
  return parts.length ? makeElement("p", "history-text", parts.join(" · ")) : null;
}

function renderList({ kind, items }, exercise, totalWeeks) {
  const list = makeElement("ul", "history-list");
  for (const { session, entry, score } of [...items].reverse()) {
    const formatted = formatEntry(entry, exercise.log);
    const row = makeElement("li");
    const text = makeElement("div", "history-entry");
    const values = makeElement("strong", "", formatted.text);
    text.append(makeElement("span", "", trainingDetail(session, totalWeeks)), values);
    if (entry.note) text.append(makeElement("em", "", `„${entry.note}“`));
    row.append(text);
    if (kind !== "power") row.append(makeElement("span", "history-score", score ? formatScore(score, kind) : "–"));
    list.append(row);
  }
  return list;
}
