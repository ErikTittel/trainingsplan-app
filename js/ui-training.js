// Oberfläche: Trainingsmodus – eine bildschirmfüllende Seite je Schritt (Aufwärmen, dann jede
// Übung) statt der scrollbaren Übersicht. Zwei Ansichten einer Übung: große Anweisungen und
// „Eingabe“ (Anweisungen verkleinert oben, Protokollbereich darunter). Die Schrift wird so groß
// gewählt, wie sie ohne Scrollen auf den Bildschirm passt (fitText).

import { makeElement, makeButton } from "./dom.js";
import { formatEntry, formatTempo, trainingDetail } from "./format.js";
import { renderLogPanel, updateLogPanel } from "./ui-log-panel.js";
import { warmupSteps } from "./ui-workout.js";

const elements = {
  overview: document.querySelector(".app-shell"),
  training: document.querySelector("#training"),
  position: document.querySelector("#training-position"),
  close: document.querySelector("#training-close"),
  safety: document.querySelector("#training-safety"),
  back: document.querySelector("#training-back"),
  forward: document.querySelector("#training-forward"),
  text: document.querySelector("#training-text"),
  action: document.querySelector("#training-action"),
  safetyDialog: document.querySelector("#safety-dialog"),
  safetyClose: document.querySelector("#safety-close")
};

// Schriftgrößen in rem [kleinste, größte]: main = Name, Vorgabe, letzte Leistung;
// detail = Zweck, Ablauf, Hinweis. Beide wachsen gemeinsam, main bleibt immer deutlich größer.
const FONT_RANGES = {
  page: { main: [1.4, 2.7], detail: [0.85, 1.6] },
  entry: { main: [1.05, 1.5], detail: [0.85, 1] }
};
// Halbierungsschritte bei der Suche nach der größten passenden Schrift
const FIT_STEPS = 8;
// Wartezeit nach dem Drehen, bis iOS seine Drehanimation beendet hat (Millisekunden)
const ROTATION_SETTLE_MS = 400;

let fontRange = FONT_RANGES.page;

// Einmalig: feste Knöpfe binden. actions = { onClose, onBack, onForward }
export function setupTraining(actions) {
  // Ein noch nicht übernommener Wert wird durch blur() gespeichert, bevor die Seite wechselt
  // (iOS nimmt dem Feld beim Antippen eines Knopfs den Fokus nicht).
  const bind = (button, action) => button.addEventListener("click", () => {
    document.activeElement?.blur();
    action();
  });
  bind(elements.close, actions.onClose);
  bind(elements.back, actions.onBack);
  bind(elements.forward, actions.onForward);
  elements.safety.addEventListener("click", () => elements.safetyDialog.showModal());
  elements.safetyClose.addEventListener("click", () => elements.safetyDialog.close());
  elements.safetyDialog.addEventListener("click", (event) => {
    if (event.target === elements.safetyDialog) elements.safetyDialog.close();
  });
  // Drehen des Geräts, Meldungszeile ein/aus: Schrift neu einpassen
  new ResizeObserver(fitText).observe(elements.text);
  let timer = null;
  window.matchMedia("(orientation: portrait)").addEventListener("change", () => {
    clearTimeout(timer);
    timer = setTimeout(realign, ROTATION_SETTLE_MS);
  });
}

// Nach dem Drehen: Seite an den Fensteranfang setzen und neu anordnen. iOS behielt sonst die
// Tippflächen der vorherigen Ausrichtung, und kein Knopf reagierte mehr.
function realign() {
  if (elements.training.hidden) return;
  window.scrollTo(0, 0);
  elements.training.classList.add("is-realigning");
  // Zwei Bilder: Die geänderte Höhe muss einmal wirklich gezeichnet werden.
  requestAnimationFrame(() => requestAnimationFrame(() => elements.training.classList.remove("is-realigning")));
}

// Zeigt das Aufwärmen. actions = { next() }
export function showWarmupPage(warmup, actions) {
  const title = makeElement("h2", "training-title", `Aufwärmen · ${warmup.duration}`);
  const steps = makeElement("ol", "training-warmup");
  steps.append(...warmupSteps(warmup));
  showPage({
    position: "Aufwärmen", canBack: false, canForward: true, range: FONT_RANGES.page,
    text: [title, steps], action: makeMainButton("Weiter →", actions.next)
  });
}

// Zeigt eine Übung. view = { exercise, phaseId, index, total, entry (Eingabe offen?), info, totalWeeks }
// info: Protokollstand (siehe app.js); actions: wie renderLogPanel, dazu openEntry(), showHistory()
export function showExercisePage(view, actions) {
  const { exercise, phaseId, index, total, info } = view;
  const isLast = index === total - 1;
  const text = [
    makeElement("h2", "training-title", exercise.name),
    renderMetrics(exercise, phaseId),
    renderPerformance(exercise, info, view.totalWeeks, actions.showHistory)
  ];
  if (exercise.why) text.push(makeElement("p", "training-purpose", exercise.why));
  const instructions = exercise.instructions[phaseId];
  if (instructions.length) {
    const list = makeElement("ul", "training-instructions");
    for (const item of instructions) list.append(makeElement("li", "", item));
    text.push(list);
  }
  if (exercise.instructionsNote) {
    const note = makeElement("p", "training-note");
    note.append(makeElement("strong", "", "Hinweis: "), exercise.instructionsNote);
    text.push(note);
  }

  let action;
  if (view.entry) {
    action = renderLogPanel(exercise, info, { ...actions, nextLabel: isLast ? "Training abschließen ✓" : "Weiter →" });
    updateLogPanel(action, info);
  } else {
    action = makeMainButton(info.today ? "Leistung ändern" : "Leistung eintragen", actions.openEntry);
  }
  showPage({
    position: `${index + 1} / ${total}`, spokenPosition: `Übung ${index + 1} von ${total}`,
    canBack: true, canForward: !isLast, range: view.entry ? FONT_RANGES.entry : FONT_RANGES.page, text, action
  });
}

// Aktualisiert nach dem Speichern Leistungszeilen und Eingabe ohne Neuaufbau (Fokus bleibt) und
// zeigt kurz die Bestätigung.
export function updateExercisePage(exercise, info, totalWeeks, showHistory) {
  elements.text.querySelector(".training-performance")
    ?.replaceWith(renderPerformance(exercise, info, totalWeeks, showHistory));
  fitText();
  const panel = elements.action.querySelector(".log-panel");
  if (!panel) return;
  updateLogPanel(panel, info);
  panel.classList.remove("just-saved");
  void panel.offsetWidth; // erzwingt neues Layout, damit die Animation erneut startet
  panel.classList.add("just-saved");
}

// Schließt den Trainingsmodus und zeigt wieder die Übersicht.
export function hideTraining() {
  if (elements.safetyDialog.open) elements.safetyDialog.close();
  elements.training.hidden = true;
  elements.overview.hidden = false;
  document.body.classList.remove("is-training");
}

function showPage(page) {
  // Die Übersicht ist ausgeblendet: So gibt es nichts, was versehentlich scrollen kann.
  elements.overview.hidden = true;
  elements.training.hidden = false;
  document.body.classList.add("is-training");
  elements.position.textContent = page.position;
  elements.position.setAttribute("aria-label", page.spokenPosition ?? page.position);
  elements.back.disabled = !page.canBack;
  elements.forward.disabled = !page.canForward;
  elements.text.replaceChildren(...page.text);
  elements.action.replaceChildren(page.action);
  window.scrollTo(0, 0);
  elements.training.scrollTop = 0;
  elements.text.scrollTop = 0;
  fontRange = page.range;
  fitText();
  const title = elements.text.querySelector(".training-title");
  title.tabIndex = -1;
  title.focus({ preventScroll: true }); // Screenreader lesen die neue Seite ab der Überschrift
}

function makeMainButton(label, onClick) {
  const button = makeButton("training-button", label);
  button.addEventListener("click", () => onClick());
  return button;
}

function renderMetrics(exercise, phaseId) {
  const metrics = makeElement("div", "training-metrics");
  metrics.append(makeElement("strong", "training-target", exercise.phaseProgression[phaseId]));
  const add = (label, value, spoken) => {
    if (!value) return;
    const metric = makeElement("span", "training-metric");
    metric.append(makeElement("small", "", label), ` ${value}`);
    if (spoken) metric.setAttribute("aria-label", spoken);
    metrics.append(metric);
  };
  const tempo = formatTempo(exercise.tempo[phaseId]);
  add("Tempo", tempo.short, tempo.long);
  add("RPE", exercise.rpe);
  add("Pause", exercise.rest);
  return metrics;
}

// Leistung vom letzten Mal (Training vor dem heutigen), ggf. der heutige Eintrag, „Historie“
function renderPerformance(exercise, info, totalWeeks, showHistory) {
  const block = makeElement("div", "training-performance");
  const add = (label, entry) => {
    const formatted = formatEntry(entry, exercise.log);
    const row = makeElement("p", "training-result");
    const value = makeElement("strong", "", formatted.text);
    value.setAttribute("aria-label", formatted.spoken);
    row.append(makeElement("small", "", label), " ", value);
    if (entry.note) row.append(" ", makeElement("em", "", `„${entry.note}“`));
    block.append(row);
  };
  if (info.previous) {
    add(`Letztes Mal (${trainingDetail(info.previous.session, totalWeeks)})`, info.previous.entry);
  } else {
    const row = makeElement("p", "training-result");
    row.append(makeElement("small", "", "Letztes Mal: noch kein Eintrag"));
    block.append(row);
  }
  if (info.today) add("Heute", info.today);
  if (info.latest) {
    const history = makeButton("log-history", "Historie");
    history.setAttribute("aria-label", `Historie ${exercise.name}`);
    history.setAttribute("aria-haspopup", "dialog");
    history.addEventListener("click", () => showHistory());
    block.append(history);
  }
  return block;
}

// Größte Schrift suchen, mit der alles ohne Scrollen passt. Passt selbst die kleinste nicht (sehr
// lange Texte, Querformat), lässt sich nur der Textbereich scrollen – so geht nichts verloren.
function fitText() {
  const { text } = elements;
  if (!text.clientHeight) return;
  const apply = (share) => {
    for (const [name, [min, max]] of Object.entries(fontRange)) {
      text.style.setProperty(`--${name}-size`, `${min + (max - min) * share}rem`);
    }
    return text.scrollHeight <= text.clientHeight;
  };
  text.classList.remove("is-too-long");
  if (apply(1)) return;
  let low = 0;
  let high = 1;
  for (let step = 0; step < FIT_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (apply(middle)) low = middle;
    else high = middle;
  }
  text.classList.toggle("is-too-long", !apply(low));
}
