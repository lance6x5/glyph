# Changelog

## 0.1.2 — 2026-12-01
- Every version is now tagged on GitHub (v0.1.2 and on) and has a release, so the version history is easy to browse.

## 0.1.1 — 2026-11-30
- Published online at https://lance6x5.github.io/glyph/ (GitHub Pages), as well as running from this folder.
- The source is kept on GitHub and synced automatically after every change.

## 0.1.0 — 2026-11-30
- First version: make QR codes for text, links, Wi-Fi networks, contact cards (vCard 3.0), email, phone calls and text messages, with a live preview as you type. The code holds your content directly: no tracking redirect, no ads, nothing that expires.
- A QR encoder written from the ISO/IEC 18004 standard: numeric, alphanumeric and UTF-8 byte modes mixed for the smallest code, versions 1–40, error correction L/M/Q/H, and the best of the eight masks.
- Download as PNG (at the size you choose, with crisp edges) or SVG, copy the image, or share it where the browser allows. Choose the colors, the quiet zone and a caption; you're warned when the colors may not scan. Print a Wi-Fi card for guests.
- Read codes with the camera or from a picture, where the browser has a built-in code reader (Chrome and Edge on Android, macOS and ChromeOS). Wi-Fi, contact and link results are shown as clear fields; links are never opened for you, and the full site name is picked out.
- Works offline after the first visit. Remembers your choices (type, colors, size) on this device, and what you typed only if you turn that on. Nothing is ever sent anywhere.
- Tooling: unit tests, a headless Chrome test that renders codes and reads them back, a type check, and local servers for Node or plain Windows PowerShell.
