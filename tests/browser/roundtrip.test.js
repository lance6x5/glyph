/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Render codes the way the app exports them (PNG through a canvas, and SVG
// through the browser's own SVG renderer), then read them back from pixels:
// with the independent matrix reader always, and with the browser's
// BarcodeDetector when it has one.
import { test, assert, run } from "./harness.js";
import { encode } from "../../src/qr/encoder.js";
import { toCanvas, toSvg, canvasToPng } from "../../src/qr/render.js";
import { wifiPayload, vcardPayload, mailtoPayload, smsPayload } from "../../src/qr/payloads.js";
import { readMatrix } from "../support/read-matrix.js";

/** @type {[string, import("../../src/qr/encoder.js").Ecc][]} */
const CASES = [
  ["01234567", "M"],
  ["HELLO WORLD", "Q"],
  ["https://example.com/a/b?c=d&e=f#g", "L"],
  ["Grüße aus Köln — 東京タワー 👋🏽", "H"],
  [wifiPayload({ ssid: 'Café "5G"; guest', password: "p:a,s;s\\w" }), "M"],
  [vcardPayload({ first: "Ada", last: "Lovelace", org: "Analytical Engines", phone: "+44 20 7946 0000", email: "ada@example.com", note: "Hi, there" }), "Q"],
  [mailtoPayload({ to: "a@example.com", subject: "Hello", body: "Line 1\nLine 2" }), "M"],
  [smsPayload({ number: "+1 555 0100", message: "On my way" }), "L"],
  ["Order 123456789012345678 ok", "H"],
  ["x".repeat(300), "M"], // version 13
  ["The quick brown fox jumps over the lazy dog. ".repeat(20), "L"], // version 21
  ["0".repeat(3000), "Q"], // numeric, version 35
  ["€".repeat(400), "H"], // version 39
  ["Ü".repeat(1400), "L"], // 2800 bytes: version 39
];

/** Sample module centres out of an image back into a matrix. @param {ImageBitmap | HTMLImageElement} img @param {number} size @param {number} margin @param {number} sizePx */
function sample(img, size, margin, sizePx) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d", { willReadFrequently: true }));
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const n = size + 2 * margin;
  const s = sizePx / n;
  const m = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = Math.floor((x + margin + 0.5) * s);
      const py = Math.floor((y + margin + 0.5) * s);
      const i = (py * c.width + px) * 4;
      m[y * size + x] = data[i] + data[i + 1] + data[i + 2] < 384 ? 1 : 0;
    }
  }
  return m;
}

/** @type {any} */
const BD = /** @type {any} */ (globalThis).BarcodeDetector;
const detectorPromise = (async () => {
  if (typeof BD !== "function") return null;
  const formats = await BD.getSupportedFormats?.() ?? [];
  return formats.includes("qr_code") ? new BD({ formats: ["qr_code"] }) : null;
})();

for (const [text, ecc] of CASES) {
  const name = `${ecc}: ${JSON.stringify(text.length > 40 ? text.slice(0, 37) + "…" : text)} (${text.length} chars)`;
  test(`PNG reads back: ${name}`, async () => {
    const qr = encode(text, { ecc });
    const margin = 4;
    const canvas = toCanvas(qr, { margin, px: (qr.size + 8) * 3, fg: "#14181f", bg: "#ffffff" });
    const bmp = await createImageBitmap(await canvasToPng(canvas));
    const back = readMatrix(sample(bmp, qr.size, margin, bmp.width), qr.size);
    bmp.close();
    assert(back.text === text, `read back ${JSON.stringify(back.text.slice(0, 60))}`);
    return `version ${qr.version}, mask ${qr.mask}, ${back.modes.join("+")}`;
  });
}

test("SVG (drawn by the browser) reads back, caption and colors included", async () => {
  for (const [text, ecc] of CASES.slice(0, 9)) {
    const qr = encode(text, { ecc });
    const margin = 4;
    const n = qr.size + 2 * margin;
    const svg = toSvg(qr, { margin, fg: "#00334d", bg: "#fffdf5", caption: "Guest Wi-Fi", px: n * 4 });
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const back = readMatrix(sample(img, qr.size, margin, n * 4), qr.size);
    URL.revokeObjectURL(url);
    assert(back.text === text, `${ecc} ${text.slice(0, 20)}: read ${back.text.slice(0, 40)}`);
  }
});

test("BarcodeDetector reads every rendered code back", async () => {
  const detector = await detectorPromise;
  if (!detector) {
    return { skip: "BarcodeDetector isn't available in this browser (it is on Chrome/Edge for Android, macOS and ChromeOS, not on Windows or Linux)" };
  }
  let n = 0;
  for (const [text, ecc] of CASES) {
    const qr = encode(text, { ecc });
    const canvas = toCanvas(qr, { margin: 4, px: Math.max(600, (qr.size + 8) * 4) });
    const bmp = await createImageBitmap(await canvasToPng(canvas));
    const found = await detector.detect(bmp);
    bmp.close();
    assert(found.length === 1, `${ecc} ${text.slice(0, 20)}: found ${found.length} codes`);
    assert(found[0].rawValue === text, `${ecc} ${text.slice(0, 20)}: read ${JSON.stringify(found[0].rawValue.slice(0, 40))}`);
    n++;
  }
  return `${n} codes`;
});

run();
