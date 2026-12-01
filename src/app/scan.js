/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Reading codes with the browser's own BarcodeDetector (Shape Detection API).
// It runs on the device; nothing is uploaded. Where a browser doesn't have
// it, we say so rather than pretend.

/**
 * @typedef {{ rawValue: string, format: string }} DetectedBarcode
 * @typedef {{ detect(source: ImageBitmapSource): Promise<DetectedBarcode[]> }} Detector
 */

/** @returns {any} */
const ctor = () => /** @type {any} */ (globalThis).BarcodeDetector;

/**
 * Can this browser read QR codes? Explains why not, if it can't.
 * @returns {Promise<{ ok: true, detector: Detector } | { ok: false, reason: string }>}
 */
export async function getDetector() {
  const BD = ctor();
  if (typeof BD !== "function") {
    return {
      ok: false,
      reason:
        "This browser can't read QR codes: it doesn't have the built-in code reader (BarcodeDetector). " +
        "Chrome and Edge have it on Android, macOS and ChromeOS. It's missing from Chrome and Edge on Windows and Linux, " +
        "from Firefox, and from Safari on most iPhones and Macs. You can still make codes here, and your phone's camera app can read them.",
    };
  }
  try {
    const formats = typeof BD.getSupportedFormats === "function" ? await BD.getSupportedFormats() : ["qr_code"];
    if (!formats.includes("qr_code")) {
      return { ok: false, reason: "This browser has a code reader, but it can't read QR codes on this device." };
    }
    return { ok: true, detector: new BD({ formats: ["qr_code"] }) };
  } catch (err) {
    return { ok: false, reason: `This browser's code reader didn't start (${err instanceof Error ? err.message : String(err)}).` };
  }
}

/**
 * Read the first QR code in an image file.
 * @param {Detector} detector @param {Blob} file
 * @returns {Promise<string | null>}
 */
export async function readFile(detector, file) {
  const bitmap = await createImageBitmap(file);
  try {
    const found = await detector.detect(bitmap);
    return found.length ? found[0].rawValue : null;
  } finally {
    bitmap.close();
  }
}

/**
 * Scan the camera until a code is seen or stop() is called.
 * @param {Detector} detector @param {HTMLVideoElement} video
 * @param {(text: string) => void} onCode called once, then the camera stops
 * @returns {Promise<{ stop: () => void }>}
 */
export async function startCamera(detector, video, onCode) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use a camera here. Cameras need a secure page (https or localhost).");
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
  video.srcObject = stream;
  await video.play().catch(() => {});
  let running = true;
  let last = 0;
  const stop = () => {
    running = false;
    for (const t of stream.getTracks()) t.stop();
    video.srcObject = null;
  };
  const tick = async (/** @type {number} */ now) => {
    if (!running) return;
    if (now - last > 120 && video.readyState >= 2) {
      last = now;
      try {
        const found = await detector.detect(video);
        if (running && found.length) {
          stop();
          onCode(found[0].rawValue);
          return;
        }
      } catch {
        // A frame that couldn't be read; try the next one.
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return { stop };
}
