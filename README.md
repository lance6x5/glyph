# Glyph

Make and read QR codes privately. Glyph puts your content straight into the code: no tracking
redirects, no ads, no "dynamic" codes that stop working when a subscription ends. Everything happens
in your browser; nothing you type or scan is sent anywhere.

© 2026 Silverlight DevTech. All rights reserved. See [LICENSE](LICENSE).

## What it does

- **Make codes** for plain text, links, Wi-Fi networks, contact cards (vCard 3.0), email, phone calls
  and text messages, with a live preview as you type.
- **Export** as PNG (whole pixels per module, so edges stay crisp) or SVG, copy the image, or share it
  where the browser supports sharing files. Choose colors (you're warned if a scanner may struggle),
  the quiet zone, error correction and a caption. Print a Wi-Fi card for guests.
- **Read codes** with the camera or from a picture, using the browser's built-in `BarcodeDetector`.
  That's in Chrome and Edge on Android, macOS and ChromeOS. Chrome and Edge on Windows and Linux,
  Firefox and most Safari versions don't have it; Glyph says so plainly instead of failing quietly.
  Wi-Fi, contact and link results are shown as fields. Links are never opened for you, and the full
  site name is picked out, with warnings for common disguises (`paypal.com@evil.example`, look-alike
  international letters, bare IP addresses, plain http).
- **Remembers** your choices (type, colors, size) in this browser. What you type, including Wi-Fi
  passwords, is kept only if you turn on "Remember what I type".
- **Works offline** after the first visit (a service worker caches the app).

The QR encoder in `src/qr/encoder.js` is written from scratch from ISO/IEC 18004: numeric,
alphanumeric and UTF-8 byte modes (mixed to make the smallest code), versions 1–40, error correction
L/M/Q/H, Reed–Solomon over GF(256), block interleaving, all eight masks scored with the standard
penalty rules, and BCH-coded format and version information. It's a plain module with no DOM, so
it runs in Node too.

## Run it

**Use it online:** https://lance6x5.github.io/glyph/

**Or run it on this computer.** It has to be served (browsers block modules from `file://`):

- Windows: double-click `start.cmd`. It uses Node.js if installed, otherwise the PowerShell server
  that comes with Windows (`scripts/serve.ps1`).
- Mac or Linux: double-click `start.command` (needs Node.js 22 or later).
- Or from a terminal: `node scripts/serve.mjs --open`. It serves http://localhost:5185/ to this
  computer only.

For a phone on the same Wi-Fi, the camera needs HTTPS: run `node scripts/make-cert.mjs` once (needs
openssl, which Git for Windows includes), then `node scripts/serve.mjs --https`, and follow what it
prints.

## Test

No npm, no build step, no dependencies. Node 22 or later.

```
node --test "tests/unit/**/*.test.js"   # unit tests (or: npm test)
node scripts/test-browser.mjs           # headless Chrome or Edge (or: npm run test:browser)
node scripts/typecheck.mjs              # JSDoc type check with the TypeScript inside VS Code
```

- Unit tests cover GF(256) arithmetic, Reed–Solomon against the ISO 18004 Annex I example
  ("01234567" at 1-M), capacity tables, alignment positions, mode selection, format and version BCH
  bits, mask penalties, Wi-Fi/vCard/mailto escaping, URL warnings, SVG output, the offline cache list,
  relative URLs and the copyright headers. Every version and level is read back by an independent
  matrix reader in `tests/support/read-matrix.js`.
- The browser tests serve the app under `/glyph/` (as GitHub Pages does) and fail on any 404. They
  render codes as PNG and SVG and read them back from pixels, drive the app's forms, check
  accessibility at phone size, and check it works offline. Where the browser has `BarcodeDetector`,
  they also decode every rendered code with it; where it doesn't (Windows, Linux), that test is
  reported as skipped.

## Files

```
index.html               the page (CSP: this origin only)
src/qr/encoder.js        QR encoder (pure)
src/qr/payloads.js       Wi-Fi, vCard, mailto, tel, SMS builders; parser for scanned text (pure)
src/qr/render.js         SVG (pure), PNG via canvas, contrast check
src/app/main.js          the interface
src/app/scan.js          camera and image reading via BarcodeDetector
src/ui/styles.css        styles; tokens in DESIGN.md
sw.js                    service worker for offline use
scripts/                 local servers, certificate helper, type check, browser test runner
tests/                   unit tests, browser tests, the independent matrix reader
```
