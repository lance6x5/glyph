/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import { encode } from "../../src/qr/encoder.js";
import * as r from "../../src/qr/render.js";
import { readMatrix } from "../support/read-matrix.js";

test("contrast ratio and scan warnings", () => {
  assert.equal(r.contrastRatio("#000000", "#ffffff").toFixed(1), "21.0");
  assert.equal(r.contrastRatio("#fff", "#fff"), 1);
  assert.equal(r.scanContrast("#000000", "#ffffff").level, "ok");
  assert.equal(r.scanContrast("#ffffff", "#000000").level, "warn"); // inverted
  assert.equal(r.scanContrast("#777777", "#ffffff").level, "warn"); // 4.5:1 just missed
  assert.equal(r.scanContrast("#cccccc", "#ffffff").level, "fail");
  assert.throws(() => r.parseHex("red"));
});

test("SVG: one path of dark runs that reads back, with a text alternative", () => {
  const qr = encode("Glyph SVG test", { ecc: "M" });
  const svg = r.toSvg(qr, { margin: 4, fg: "#112233", bg: "#fefefe", label: 'QR code: "Glyph" <test>', caption: "Home & Guest" });
  assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 29 32"/);
  assert.match(svg, /role="img" aria-label="QR code: &quot;Glyph&quot; &lt;test&gt;"/);
  assert.match(svg, /<title>QR code: &quot;Glyph&quot; &lt;test&gt;<\/title>/);
  assert.match(svg, /fill="#112233"/);
  assert.match(svg, />Home &amp; Guest<\/text>/);
  // Rebuild the matrix from the path's runs and read it.
  const d = /<path d="([^"]+)"/.exec(svg)?.[1] ?? "";
  const m = new Uint8Array(qr.size * qr.size);
  for (const run of d.matchAll(/M(\d+) (\d+)h(\d+)/g)) {
    const [x, y, w] = [Number(run[1]) - 4, Number(run[2]) - 4, Number(run[3])];
    for (let k = 0; k < w; k++) m[y * qr.size + x + k] = 1;
  }
  assert.deepEqual(m, qr.modules);
  assert.equal(readMatrix(m, qr.size).text, "Glyph SVG test");
});

test("PNG scale: whole pixels per module", () => {
  assert.equal(r.moduleScale(512, 29), 17);
  assert.equal(r.moduleScale(10, 29), 1);
});
