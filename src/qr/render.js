/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Drawing a code: SVG as a string (pure, works in Node), PNG via a canvas
// (browser only), and the color contrast check.

/** @typedef {import("./encoder.js").QrCode} QrCode */
/**
 * @typedef {object} DrawOptions
 * @property {number} [margin] quiet zone in modules (4 is the standard)
 * @property {string} [fg] dark modules, #rrggbb
 * @property {string} [bg] light modules and quiet zone, #rrggbb
 * @property {string} [caption] a line of text under the code
 * @property {string} [label] text alternative describing the content
 */

// ─── Contrast ──────────────────────────────────────────────────────────────

/** @param {string} hex #rgb or #rrggbb @returns {[number, number, number]} */
export function parseHex(hex) {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, "$&$&");
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new RangeError(`Not a color: ${hex}`);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** WCAG 2 relative luminance. @param {string} hex */
export function luminance(hex) {
  const [r, g, b] = parseHex(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1–21. @param {string} a @param {string} b */
export function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Will scanners read these colors? Most expect dark modules on a light
 * background, with strong contrast.
 * @param {string} fg @param {string} bg
 * @returns {{ ratio: number, level: "ok" | "warn" | "fail", message: string }}
 */
export function scanContrast(fg, bg) {
  const ratio = contrastRatio(fg, bg);
  const inverted = luminance(fg) > luminance(bg);
  if (ratio < 2.5) return { ratio, level: "fail", message: `Contrast is ${ratio.toFixed(1)}:1, too low for most scanners. Use a dark color on a light one.` };
  if (inverted) return { ratio, level: "warn", message: "Light on dark: many scanners can't read inverted codes. Dark on light is safest." };
  if (ratio < 4.5) return { ratio, level: "warn", message: `Contrast is ${ratio.toFixed(1)}:1. Some scanners may struggle; aim for 4.5:1 or more.` };
  return { ratio, level: "ok", message: `Contrast ${ratio.toFixed(1)}:1, dark on light. Good for scanning.` };
}

// ─── SVG ───────────────────────────────────────────────────────────────────

/** @param {string} s */
export function escapeXml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] ?? c);
}

/**
 * One path for all dark modules, a horizontal run per subpath, in module
 * units offset by the margin.
 * @param {QrCode} qr @param {number} margin
 */
export function modulePath(qr, margin) {
  const { size, modules } = qr;
  let d = "";
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!modules[y * size + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < size && modules[y * size + x]) x++;
      d += `M${start + margin} ${y + margin}h${x - start}v1h${start - x}z`;
    }
  }
  return d;
}

const CAPTION_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/**
 * A self-contained SVG. Width and height in px are a hint for programs that
 * need one; it scales cleanly to any size.
 * @param {QrCode} qr @param {DrawOptions & { px?: number }} [opts]
 */
export function toSvg(qr, opts = {}) {
  const margin = opts.margin ?? 4;
  const fg = opts.fg ?? "#000000";
  const bg = opts.bg ?? "#ffffff";
  const n = qr.size + margin * 2;
  const caption = (opts.caption ?? "").trim();
  // Caption band: 3 modules high (2 for the text, 1 of air), or more for small codes.
  const capH = caption ? Math.max(3, Math.round(n * 0.09)) : 0;
  const h = n + capH;
  const px = opts.px ?? n * 8;
  const pxH = Math.round((px * h) / n);
  const label = opts.label ?? "QR code";
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${h}" width="${px}" height="${pxH}" role="img" aria-label="${escapeXml(label)}" shape-rendering="crispEdges">`;
  svg += `<title>${escapeXml(label)}</title>`;
  svg += `<rect width="${n}" height="${h}" fill="${escapeXml(bg)}"/>`;
  svg += `<path d="${modulePath(qr, margin)}" fill="${escapeXml(fg)}"/>`;
  if (caption) {
    const fontSize = capH * 0.55;
    // Squeeze a long caption to fit (estimating ~0.6 em per character).
    const fit = caption.length * fontSize * 0.6 > n - 2 ? ` textLength="${n - 2}" lengthAdjust="spacingAndGlyphs"` : "";
    svg += `<text x="${n / 2}" y="${(n + capH * 0.6).toFixed(2)}" font-family="${escapeXml(CAPTION_FONT)}" font-size="${fontSize.toFixed(2)}" font-weight="600" text-anchor="middle" fill="${escapeXml(fg)}"${fit}>${escapeXml(caption)}</text>`;
  }
  return svg + "</svg>";
}

// ─── PNG (browser) ─────────────────────────────────────────────────────────

/**
 * Pixels per module for a target width: whole pixels only, so every module
 * edge is sharp. The image comes out at or just under the requested size.
 * @param {number} target px @param {number} modules total incl. quiet zone
 */
export const moduleScale = (target, modules) => Math.max(1, Math.floor(target / modules));

/**
 * Draw onto a canvas: integer pixels per module, caption below if given.
 * @param {QrCode} qr @param {DrawOptions & { px: number }} opts
 * @returns {HTMLCanvasElement}
 */
export function toCanvas(qr, opts) {
  const margin = opts.margin ?? 4;
  const fg = opts.fg ?? "#000000";
  const bg = opts.bg ?? "#ffffff";
  const n = qr.size + margin * 2;
  const s = moduleScale(opts.px, n);
  const w = n * s;
  const caption = (opts.caption ?? "").trim();
  const capH = caption ? Math.max(3, Math.round(n * 0.09)) * s : 0;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = w + capH;
  const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = fg;
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (qr.modules[y * qr.size + x]) ctx.fillRect((x + margin) * s, (y + margin) * s, s, s);
    }
  }
  if (caption) {
    const fontPx = capH * 0.55;
    ctx.font = `600 ${fontPx}px ${CAPTION_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(caption, w / 2, w + capH * 0.6, w - 2 * s);
  }
  return c;
}

/** @param {HTMLCanvasElement} canvas @returns {Promise<Blob>} */
export function canvasToPng(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the PNG"))), "image/png"));
}
