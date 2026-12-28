// Projektregeln, die man beim Ändern leicht übersieht (CLAUDE.md, docs/architektur.md).

import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROOT } from "./hilfen/browser.js";

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const scripts = readdirSync(join(ROOT, "js"), { recursive: true })
  .filter((name) => name.endsWith(".js"))
  .map((name) => `js/${name.replaceAll("\\", "/")}`);

test("Service Worker: APP_SHELL enthält alle Skripte und nur vorhandene Dateien", () => {
  const appShell = read("sw.js").match(/APP_SHELL = \[([^\]]*)\]/)[1];
  const files = [...appShell.matchAll(/"\.\/([^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(scripts.filter((script) => !files.includes(script)), [], "fehlt in APP_SHELL");
  assert.deepEqual(files.filter((file) => !existsSync(join(ROOT, file))), [], "gibt es nicht");
});

test("nur ein Modul greift auf localStorage zu", () => {
  const users = scripts.filter((script) => /\blocalStorage\./.test(read(script)));
  assert.equal(users.length, 1, users.join(", "));
});

test("Inhalte werden nie als HTML eingefügt", () => {
  const users = scripts.filter((script) => /\.(innerHTML|outerHTML|insertAdjacentHTML)\b/.test(read(script)));
  assert.deepEqual(users, []);
});
