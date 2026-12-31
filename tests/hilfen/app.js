// Bedient die App im Browser so, wie ein Nutzer es tut: Bedienelemente werden über ihre sichtbare
// Beschriftung (bzw. die für Screenreader) gefunden, geprüft wird sichtbarer Text. So bleiben die
// Tests gültig, wenn sich Module, IDs, CSS-Klassen oder der Aufbau der Seite ändern.

import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { startServer, tempDir, waitFor } from "./browser.js";

// Montag in Woche 3 des Testplans
export const MONDAY = "2027-01-18T10:00:00+01:00";
export const LOG_KEY = "trainingsplan.log.v1";
export const PLAN_KEY = "trainingsplan.plan";

// Läuft in der Seite vor der App: stellt die Uhr, legt den Startinhalt des Speichers an und ersetzt
// die Systemdialoge (Teilen, Zwischenablage), die es im unsichtbaren Browser nicht gibt.
function preparePage(now, storage) {
  const RealDate = Date;
  const offset = RealDate.parse(sessionStorage.getItem("test-now") ?? now) - RealDate.now();
  window.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(RealDate.now() + offset);
    }
    static now() { return RealDate.now() + offset; }
  };
  if (!sessionStorage.getItem("test-ready")) {
    sessionStorage.setItem("test-ready", "1");
    for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
  }
  delete Navigator.prototype.canShare;
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async (text) => { window.testClipboard = text; } }
  });

  const clean = (text) => text.replace(/\s+/g, " ").trim();
  const nameOf = (element) => {
    if (element.ariaLabel) return element.ariaLabel;
    if (element.labels?.length) return clean(element.labels[0].textContent);
    const copy = element.cloneNode(true);
    for (const hidden of copy.querySelectorAll("[aria-hidden=true]")) hidden.remove();
    return clean(copy.textContent);
  };
  window.test = {
    text: () => clean(document.body.innerText),
    // Sichtbarer Knopf (bzw. Eingabefeld): genaue Beschriftung, sonst Anfang der Beschriftung
    find(name, kind = "button") {
      const visible = [...document.querySelectorAll(kind === "field" ? "input, textarea" : "button, summary")]
        .filter((element) => element.checkVisibility());
      return visible.find((element) => nameOf(element) === name)
        ?? visible.find((element) => nameOf(element).startsWith(name));
    }
  };
}

// Öffnet die App auf einem „neuen Gerät“ (leerer Speicher). Am Ende des Tests wird aufgeräumt und
// geprüft, dass es keine Skriptfehler, fehlenden Dateien oder Anfragen an fremde Server gab.
// options: now (Uhrzeit), storage ({ Schlüssel: Objekt oder Text }), width (Breite in px)
export async function openApp(t, browser, { now = MONDAY, storage = {}, width = 390 } = {}) {
  const server = await startServer();
  const files = await tempDir();
  const { browserContextId } = await browser.send("Target.createBrowserContext");
  const { targetId } = await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);

  const problems = [];
  let fileChooser = null;
  const app = {
    confirmAnswer: true // Antwort auf Rückfragen
  };
  const confirms = [];
  // Wartet auf die nächste Rückfrage und gibt ihren Text zurück
  app.confirmText = async () => {
    await waitFor(() => confirms.length, () => "Es kam keine Rückfrage.");
    return confirms.shift();
  };

  browser.listen(sessionId, (method, params) => {
    if (method === "Runtime.exceptionThrown") {
      problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    } else if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      problems.push(params.args.map((arg) => arg.value ?? arg.description).join(" "));
    } else if (method === "Network.requestWillBeSent") {
      const { url } = params.request;
      if (!url.startsWith(server.url) && !/^(blob|data):/.test(url)) problems.push(`Anfrage außerhalb der App: ${url}`);
    } else if (method === "Page.javascriptDialogOpening") {
      confirms.push(params.message);
      send("Page.handleJavaScriptDialog", { accept: app.confirmAnswer });
    } else if (method === "Page.fileChooserOpened") {
      fileChooser = params;
    }
  });

  t.after(async () => {
    await browser.send("Target.disposeBrowserContext", { browserContextId });
    await server.stop();
    await files.remove();
    assert.deepEqual([...problems, ...server.missing.map((path) => `Datei fehlt: ${path}`)], []);
  });

  // Führt eine Funktion in der Seite aus
  app.run = async (fn, ...args) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true, awaitPromise: true, userGesture: true
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  app.text = () => app.run(() => window.test.text());

  // Wartet, bis alle Texte zu sehen sind
  app.sees = async (...texts) => {
    let shown = "";
    const missing = () => texts.filter((text) => !shown.includes(text));
    await waitFor(async () => {
      shown = await app.text();
      return missing().length === 0;
    }, () => `Nicht zu sehen: ${missing().map((text) => `„${text}“`).join(", ")}\nStattdessen: ${shown}`);
  };
  // Wartet, bis keiner der Texte (mehr) zu sehen ist
  app.seesNot = async (...texts) => {
    let shown = "";
    await waitFor(async () => {
      shown = await app.text();
      return texts.every((text) => !shown.includes(text));
    }, () => `Sollte nicht zu sehen sein: ${texts.join(", ")}\nSeite: ${shown}`);
  };

  const waitForControl = (name, kind) => waitFor(
    () => app.run((...wanted) => Boolean(window.test.find(...wanted)), name, kind),
    async () => `Kein ${kind === "field" ? "Eingabefeld" : "Knopf"} „${name}“ zu sehen.\nSeite: ${await app.text()}`
  );
  app.isEnabled = async (name) => {
    await waitForControl(name);
    return app.run((wanted) => !window.test.find(wanted).disabled, name);
  };
  app.isPressed = async (name) => {
    await waitForControl(name);
    return app.run((wanted) => window.test.find(wanted).ariaPressed === "true", name);
  };
  app.value = async (name) => {
    await waitForControl(name, "field");
    return app.run((wanted) => window.test.find(wanted, "field").value, name);
  };
  app.click = async (...names) => {
    for (const name of names) {
      assert.ok(await app.isEnabled(name), `„${name}“ ist gesperrt.`);
      await app.run((wanted) => window.test.find(wanted).click(), name);
    }
  };
  // Tippt mit dem Finger auf die Stelle, an der ein Text steht – was dort liegt, reagiert.
  app.tap = async (text) => {
    await app.sees(text);
    const point = await app.run((wanted) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.data.includes(wanted) || !node.parentElement.checkVisibility()) continue;
        node.parentElement.scrollIntoView({ block: "center" });
        const range = document.createRange();
        range.selectNodeContents(node);
        const { left, top, width, height } = range.getClientRects()[0];
        return { x: left + width / 2, y: top + height / 2 };
      }
      return null;
    }, text);
    assert.ok(point, `Text „${text}“ nicht gefunden.`);
    const mouse = { ...point, button: "left", clickCount: 1 };
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
  };
  // Dreht das Gerät ins Querformat bzw. zurück ins Hochformat
  app.rotate = async (landscape) => {
    const size = landscape ? { width: 760, height: width } : { width, height: 760 };
    await send("Emulation.setDeviceMetricsOverride", { ...size, deviceScaleFactor: 1, mobile: true });
    await waitFor(() => app.run((wanted) => innerWidth === wanted, size.width), () => "Drehen hat nicht geklappt.");
  };
  // Tippt in ein Feld (ersetzt den Inhalt). Der Fokus bleibt im Feld; app.enter() übernimmt den Wert.
  app.type = async (name, text) => {
    await waitForControl(name, "field");
    await app.run((wanted) => {
      const field = window.test.find(wanted, "field");
      field.focus();
      field.select();
    }, name);
    await send("Input.insertText", { text });
  };
  app.enter = async () => {
    const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  };

  // Tippt auf einen Knopf, der die Dateiauswahl öffnet, und wählt eine Datei mit diesem Inhalt
  // (Objekte werden als JSON geschrieben).
  app.chooseFile = async (button, content) => {
    const path = join(files.path, "datei.json");
    await writeFile(path, typeof content === "string" ? content : JSON.stringify(content));
    fileChooser = null;
    await app.click(button);
    await waitFor(() => fileChooser, () => `„${button}“ hat keine Dateiauswahl geöffnet.`);
    await send("DOM.setFileInputFiles", { files: [path], backendNodeId: fileChooser.backendNodeId });
  };
  // Tippt auf einen Knopf, der eine Datei herunterlädt. Ergebnis: { filename, text }
  app.download = async (button, extension) => {
    await app.click(button);
    const filename = await waitFor(
      async () => (await readdir(files.path)).find((name) => name.endsWith(extension) && name !== "datei.json"),
      () => `„${button}“ hat keine Datei heruntergeladen.`
    );
    return { filename, text: await readFile(join(files.path, filename), "utf8") };
  };
  app.clipboard = () => waitFor(
    () => app.run(() => window.testClipboard),
    () => "Es wurde nichts in die Zwischenablage kopiert."
  );

  // Gespeicherter Inhalt (JSON) oder null
  app.stored = async (key) => JSON.parse(await app.run((name) => localStorage.getItem(name), key));

  const waitForStart = () => waitFor(
    () => app.run(() => document.readyState === "complete" && Boolean(window.test?.find("Protokoll sichern")
      ?? window.test?.find("Training verlassen"))),
    async () => `Die App ist nicht gestartet.\nSeite: ${await app.text()}\n${problems.join("\n")}`
  );
  // Schließt die App und öffnet sie wieder – auf Wunsch zu einer anderen Zeit
  app.reopen = async (laterNow) => {
    if (laterNow) await app.run((time) => sessionStorage.setItem("test-now", time), laterNow);
    await app.run(() => { window.test = undefined; });
    await send("Page.reload");
    await waitForStart();
  };
  // Netz weg – vorher warten, bis der Service Worker alle Dateien im Cache hat
  app.goOffline = async () => {
    await app.run(() => navigator.serviceWorker.ready.then(() => true));
    await server.stop();
  };

  await Promise.all(["Page", "Runtime", "Network", "DOM"].map((domain) => send(`${domain}.enable`)));
  await send("Emulation.setDeviceMetricsOverride", { width, height: 760, deviceScaleFactor: 1, mobile: true });
  await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/Berlin" });
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await send("Page.setInterceptFileChooserDialog", { enabled: true });
  await browser.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: files.path, browserContextId });
  const texts = Object.fromEntries(Object.entries(storage)
    .map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]));
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(${preparePage})(${JSON.stringify(now)}, ${JSON.stringify(texts)})`
  });
  await send("Page.navigate", { url: server.url });
  await waitForStart();
  return app;
}
