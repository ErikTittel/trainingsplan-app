// Technik der Browser-Tests: kleiner Webserver und Fernsteuerung eines installierten Chrome, Edge
// oder Chromium über das DevTools-Protokoll. Nur Node-Bordmittel, keine Pakete.
// Die Tests selbst benutzen nur app.js (Bedienung aus Sicht des Nutzers).

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const TIMEOUT_MS = 5000;

// Wiederholt check(), bis etwas Wahres herauskommt. Läuft die Zeit ab: Fehler mit describe().
export async function waitFor(check, describe, timeout = TIMEOUT_MS) {
  const end = Date.now() + timeout;
  for (;;) {
    const result = await check();
    if (result) return result;
    if (Date.now() > end) throw new Error(await describe());
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export async function tempDir() {
  const path = await mkdtemp(join(tmpdir(), "trainingsplan-test-"));
  return { path, remove: () => rm(path, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }) };
}

// ---------------------------------------------------------------------------
// Webserver – liefert die App wie GitHub Pages in einem Unterordner aus
// ---------------------------------------------------------------------------

const BASE_PATH = "/trainingsplan-app/";
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".md": "text/markdown", ".png": "image/png"
};

// missing: angefragte Adressen, die es nicht gibt
export async function startServer() {
  const missing = [];
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    try {
      if (!path.startsWith(BASE_PATH)) throw new Error("außerhalb des Unterordners");
      const file = normalize(join(ROOT, path.slice(BASE_PATH.length) || "index.html"));
      if (!file.startsWith(normalize(ROOT + sep))) throw new Error("außerhalb des Projekts");
      const content = await readFile(file);
      response.writeHead(200, { "content-type": `${TYPES[extname(file)] ?? "application/octet-stream"}; charset=utf-8` });
      response.end(content);
    } catch (error) {
      missing.push(path);
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}${BASE_PATH}`,
    missing,
    stop: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    })
  };
}

// ---------------------------------------------------------------------------
// Browser
// ---------------------------------------------------------------------------

function findBrowser() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const windows = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
    .filter(Boolean)
    .flatMap((folder) => [
      join(folder, "Google/Chrome/Application/chrome.exe"),
      join(folder, "Microsoft/Edge/Application/msedge.exe")
    ]);
  const found = [
    ...windows,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge"
  ].find((path) => existsSync(path));
  if (!found) {
    throw new Error("Für die Browser-Tests wird Chrome, Edge oder Chromium gebraucht. Pfad ggf. in der Umgebungsvariable BROWSER_PATH angeben.");
  }
  return found;
}

// Startet den Browser unsichtbar mit leerem Profil. Ergebnis:
//   send(method, params, sessionId) – Befehl des DevTools-Protokolls
//   listen(sessionId, handler)      – Ereignisse einer Seite: handler(method, params)
//   close()
export async function startBrowser() {
  const profile = await tempDir();
  const child = spawn(findBrowser(), [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile.path}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "about:blank"
  ], { stdio: "ignore" });
  const exited = new Promise((resolve) => { child.once("exit", resolve); });
  let startError = null;
  child.on("error", (error) => { startError = error; });

  // Der Browser legt Port und Pfad seiner Schnittstelle in dieser Datei ab.
  const address = await waitFor(async () => {
    if (startError) throw startError;
    const text = await readFile(join(profile.path, "DevToolsActivePort"), "utf8").catch(() => "");
    return text.includes("\n") ? text.trim().split("\n") : null;
  }, () => "Der Browser ist nicht gestartet.", 30000);

  const socket = new WebSocket(`ws://127.0.0.1:${address[0]}${address[1]}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Keine Verbindung zum Browser."));
  });

  let lastId = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id === undefined) {
      listeners.get(message.sessionId)?.(message.method, message.params);
      return;
    }
    const { resolve, reject, method } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(`${method}: ${message.error.message}`));
    else resolve(message.result);
  };

  // Ohne Verbindung kommt keine Antwort mehr – offene und neue Befehle scheitern dann sofort, sonst
  // würde der Testlauf hängen (auch beim Schließen: der Browser endet manchmal, ohne zu antworten).
  const lostConnection = (method) => new Error(`${method}: Verbindung zum Browser beendet.`);
  socket.onclose = () => {
    for (const { reject, method } of pending.values()) reject(lostConnection(method));
    pending.clear();
  };

  const send = (method, params = {}, sessionId = undefined) => new Promise((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) {
      reject(lostConnection(method));
      return;
    }
    lastId += 1;
    pending.set(lastId, { resolve, reject, method });
    socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
  });

  return {
    send,
    listen: (sessionId, handler) => listeners.set(sessionId, handler),
    close: async () => {
      await send("Browser.close").catch(() => {});
      socket.close();
      await exited;
      await profile.remove();
    }
  };
}
