/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The offline cache lists every file the app loads, every path in the app is
// relative (so it runs under a sub-path such as GitHub Pages' /glyph/), and
// nothing points off this origin.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (/** @type {string} */ f) => fs.readFileSync(path.join(ROOT, f), "utf8");

function precache() {
  const sw = read("sw.js");
  const block = sw.slice(sw.indexOf("PRECACHE-START"), sw.indexOf("PRECACHE-END"));
  return [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** Files under src/ plus what index.html links. */
function appFiles() {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else out.push(rel);
    }
  };
  walk("src");
  return out;
}

test("the service worker precaches exactly the app's files", () => {
  const list = precache();
  for (const f of list) if (f !== "./") assert.ok(fs.existsSync(path.join(ROOT, f)), `missing: ${f}`);
  for (const f of appFiles()) assert.ok(list.includes(f), `not precached: ${f}`);
  const html = read("index.html");
  for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) assert.ok(list.includes(m[1]), `index.html loads ${m[1]} but it isn't precached`);
});

test("every URL is relative, and none leaves this origin", () => {
  const files = ["index.html", "manifest.webmanifest", "sw.js", "src/ui/styles.css", ...appFiles().filter((f) => f.endsWith(".js"))];
  for (const f of files) {
    const s = read(f);
    for (const m of s.matchAll(/(?:href|src|start_url|scope)["']?\s*[:=]\s*["']([^"']*)["']/g)) {
      assert.ok(!m[1].startsWith("/"), `${f}: root-relative URL ${m[1]}`);
    }
    for (const m of s.matchAll(/url\(\s*["']?([^"')]+)/g)) assert.ok(!m[1].startsWith("/") && !/^https?:/.test(m[1]), `${f}: ${m[1]}`);
    for (const m of s.matchAll(/\b(?:import|from)\s*\(?\s*["']([^"']+)["']/g)) assert.ok(m[1].startsWith("./") || m[1].startsWith("../"), `${f}: import ${m[1]}`);
    assert.doesNotMatch(s.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, ""), /\bfetch\(\s*["']https?:|<script[^>]+src="https?:|<link[^>]+href="https?:/, f);
  }
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.match(read("src/app/main.js"), /serviceWorker\.register\("sw\.js"\)/);
  assert.ok(fs.existsSync(path.join(ROOT, ".nojekyll")));
});

test("the page's Content Security Policy allows this origin only", () => {
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read("index.html"))?.[1] ?? "";
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /connect-src 'self' blob:/);
  assert.doesNotMatch(csp, /https?:|\*|unsafe-inline|unsafe-eval/);
});

test("versions agree", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.match(read("src/app/main.js"), new RegExp(`APP_VERSION = "${pkg.version}"`));
  const first = read("CHANGELOG.md").split("\n").slice(0, 3);
  assert.deepEqual(first.slice(0, 2), ["# Changelog", ""]);
  assert.match(first[2], /^## (\d+\.\d+\.\d+) — \d{4}-\d{2}-\d{2}$/);
  assert.equal(first[2].split(" ")[1], pkg.version);
});

test("every first-party file starts with the copyright header", () => {
  const skip = new Set([".nojekyll", "package.json", "manifest.webmanifest", ".gitattributes"]);
  /** @type {string[]} */
  const files = [];
  const walk = (/** @type {string} */ dir) => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if ([".git", "dist", ".cert", "node_modules", ".claude"].includes(e.name)) continue;
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) walk(rel);
      else if (!skip.has(rel) && /\.(js|mjs|css|html|svg|ps1|cmd|command)$|^\.gitignore$/.test(rel)) files.push(rel);
    }
  };
  walk("");
  assert.ok(files.length > 15);
  for (const f of files) {
    const head = read(f).split("\n").slice(0, 3).join("\n");
    assert.match(head, /Glyph · © 2026 Silverlight DevTech\. All rights reserved\./, f);
  }
});
