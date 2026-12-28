// Kleine Helfer zum Aufbau der Oberfläche. Inhalte werden immer als Text gesetzt
// (textContent), nie als HTML (innerHTML) – so kann nichts aus der Plandatei oder dem
// Protokoll als Code ausgeführt werden.

export function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// SVG-Element mit Attributen (für Diagramme)
export function makeSvgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

// Knopf, der kein Formular absendet
export function makeButton(className, text) {
  const button = makeElement("button", className, text);
  button.type = "button";
  return button;
}
