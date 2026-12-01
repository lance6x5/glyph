/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Tiny in-page test harness. Results go to window.__testResults for
// scripts/test-browser.mjs, and to the page for manual runs.

/** @type {{ name: string, fn: () => unknown }[]} */
const queue = [];

/** @param {string} name @param {() => unknown} fn */
export function test(name, fn) {
  queue.push({ name, fn });
}

/** @param {unknown} cond @param {string} [msg] */
export function assert(cond, msg = "assertion failed") {
  if (!cond) throw new Error(msg);
}

export async function run() {
  /** @type {{ name: string, ok: boolean, skipped?: boolean, detail?: string }[]} */
  const results = [];
  for (const t of queue) {
    try {
      // A test may return a string (a note on a passing result) or
      // { skip: reason } when it couldn't run here.
      const note = await t.fn();
      if (note && typeof note === "object" && "skip" in note) results.push({ name: t.name, ok: true, skipped: true, detail: String(note.skip) });
      else results.push({ name: t.name, ok: true, ...(typeof note === "string" ? { detail: note } : {}) });
    } catch (err) {
      results.push({ name: t.name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }
  const out = document.getElementById("out");
  if (out) out.textContent = results.map((r) => `${r.skipped ? "skip" : r.ok ? "ok  " : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`).join("\n");
  /** @type {any} */ (window).__testResults = results;
}
