/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The page: make a code from a form with a live preview, export it, and read
// codes with the camera or from a picture. Everything stays on this device.

import { encode, CapacityError } from "../qr/encoder.js";
import { toSvg, toCanvas, canvasToPng, scanContrast, moduleScale } from "../qr/render.js";
import * as P from "../qr/payloads.js";
import { getDetector, readFile, startCamera } from "./scan.js";

export const APP_VERSION = "0.1.0";

const SETTINGS_KEY = "glyph.settings.v1";
const CONTENTS_KEY = "glyph.contents.v1";
const SETTING_FIELDS = ["kind", "ecc", "margin", "px", "fg", "bg", "remember"];
const NOT_CONTENT = new Set([...SETTING_FIELDS]);

/** @template {HTMLElement} T @param {string} id @returns {T} */
const $ = (id) => /** @type {T} */ (document.getElementById(id));
const form = /** @type {HTMLFormElement} */ ($("make-form"));

/** @param {string} name */
const field = (name) => /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement} */ (form.elements.namedItem(name));
/** @param {string} name */
const val = (name) => {
  const el = form.elements.namedItem(name);
  if (el instanceof RadioNodeList) return el.value;
  if (el instanceof HTMLInputElement && el.type === "checkbox") return el.checked ? "1" : "";
  return el && "value" in el ? String(el.value) : "";
};
/** @param {string} name */
const checked = (name) => /** @type {HTMLInputElement} */ (form.elements.namedItem(name)).checked;

// ─── Storage ──────────────────────────────────────────────────────────────

/** @param {string} key */
function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
/** @param {string} key @param {unknown} value */
function save(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode): settings just won't stick.
  }
}

/** Every named control in the form, once. */
function controlNames() {
  const names = new Set();
  for (const el of Array.from(form.elements)) {
    const n = /** @type {HTMLInputElement} */ (el).name;
    if (n) names.add(n);
  }
  return [...names];
}

/** @param {Record<string, string | boolean>} values */
function restore(values) {
  for (const [name, v] of Object.entries(values)) {
    const el = form.elements.namedItem(name);
    if (!el) continue;
    if (el instanceof RadioNodeList) {
      for (const r of Array.from(el)) {
        const input = /** @type {HTMLInputElement} */ (r);
        input.checked = input.value === v;
      }
    } else if (el instanceof HTMLInputElement && el.type === "checkbox") {
      el.checked = Boolean(v);
    } else if ("value" in el) {
      /** @type {HTMLInputElement} */ (el).value = String(v);
    }
  }
}

function persist() {
  /** @type {Record<string, string | boolean>} */
  const settings = {};
  for (const n of SETTING_FIELDS) settings[n] = n === "remember" ? checked(n) : val(n);
  save(SETTINGS_KEY, settings);
  if (checked("remember")) {
    /** @type {Record<string, string | boolean>} */
    const contents = {};
    for (const n of controlNames()) {
      if (NOT_CONTENT.has(n)) continue;
      const el = form.elements.namedItem(n);
      contents[n] = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : val(n);
    }
    save(CONTENTS_KEY, contents);
  } else {
    save(CONTENTS_KEY, null);
  }
}

// ─── What goes in the code ────────────────────────────────────────────────

/** @param {string} s @param {number} n */
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/**
 * The text to encode for the current form, plus a description of it for
 * people who can't see the code (never including a password).
 * @returns {{ text: string, label: string, caption: string }}
 */
function currentPayload() {
  const kind = /** @type {P.Kind} */ (val("kind"));
  const caption = val("caption").trim();
  switch (kind) {
    case "url": {
      const text = P.urlPayload(val("url"));
      return { text, label: `QR code for the link ${text}`, caption };
    }
    case "wifi": {
      const ssid = val("ssid");
      if (!ssid) return { text: "", label: "", caption };
      const security = /** @type {"WPA" | "WEP" | "nopass"} */ (val("security"));
      const text = P.wifiPayload({ ssid, password: val("password"), security, hidden: checked("hidden") });
      const how = security === "nopass" ? "an open network" : `${security}${val("password") ? ", password included" : ", no password entered"}`;
      return { text, label: `QR code to join the Wi-Fi network "${ssid}" (${how})`, caption };
    }
    case "vcard": {
      /** @type {P.Contact} */
      const c = {
        first: val("first"), last: val("last"), org: val("org"), title: val("title"), phone: val("vphone"), email: val("vemail"),
        url: val("vurl"), street: val("street"), city: val("city"), region: val("region"), postcode: val("postcode"), country: val("country"), note: val("note"),
      };
      if (!Object.values(c).some((v) => v?.trim())) return { text: "", label: "", caption };
      const who = [c.first, c.last].map((s) => s?.trim()).filter(Boolean).join(" ") || c.org?.trim() || "a contact";
      return { text: P.vcardPayload(c), label: `QR code with the contact card for ${who}`, caption };
    }
    case "email": {
      const to = val("to").trim();
      if (!to) return { text: "", label: "", caption };
      const subject = val("subject");
      return { text: P.mailtoPayload({ to, subject, body: val("body") }), label: `QR code to email ${to}${subject ? `, subject "${clip(subject, 60)}"` : ""}`, caption };
    }
    case "phone": {
      const n = P.cleanPhone(val("phone"));
      if (!n.replace("+", "")) return { text: "", label: "", caption };
      return { text: P.telPayload(n), label: `QR code to call ${n}`, caption };
    }
    case "sms": {
      const n = P.cleanPhone(val("smsto"));
      if (!n.replace("+", "")) return { text: "", label: "", caption };
      const message = val("message");
      return { text: P.smsPayload({ number: n, message }), label: `QR code to text ${n}${message ? `: "${clip(message, 80)}"` : ""}`, caption };
    }
    default: {
      const text = val("text");
      return { text, label: `QR code with the text "${clip(text.replace(/\s+/g, " ").trim(), 120)}"`, caption };
    }
  }
}

// ─── Live preview ─────────────────────────────────────────────────────────

/** @type {{ qr: import("../qr/encoder.js").QrCode, text: string, label: string, caption: string } | null} */
let current = null;

/** @param {string} name @param {number} lo @param {number} hi @param {number} fallback */
function numberOf(name, lo, hi, fallback) {
  const n = Math.round(Number(val(name)));
  return Number.isFinite(n) && val(name) !== "" ? Math.min(hi, Math.max(lo, n)) : fallback;
}

const look = () => ({
  margin: numberOf("margin", 0, 16, 4),
  px: numberOf("px", 64, 4096, 1024),
  fg: val("fg") || "#14181f",
  bg: val("bg") || "#ffffff",
});

function showKindFields() {
  const kind = val("kind");
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll(".kind-fields"))) el.hidden = el.dataset.kind !== kind;
  const pw = /** @type {HTMLElement} */ (document.querySelector("[data-needs-password]"));
  pw.hidden = val("security") === "nopass";
}

function update() {
  showKindFields();
  const { margin, px, fg, bg } = look();
  const c = scanContrast(fg, bg);
  const contrast = $("contrast");
  contrast.textContent = c.message;
  contrast.className = `contrast ${c.level}`;

  const { text, label, caption } = currentPayload();
  const codeEl = $("code");
  const err = $("make-error");
  err.hidden = true;
  $("payload").textContent = text;
  $("make-status").textContent = "";
  if (!text) {
    current = null;
    codeEl.replaceChildren();
    $("empty").hidden = false;
    $("code-info").textContent = "";
    setActions(false);
    persist();
    return;
  }
  $("empty").hidden = true;
  try {
    const ecc = /** @type {import("../qr/encoder.js").Ecc} */ (val("ecc") || "M");
    const qr = encode(text, { ecc });
    current = { qr, text, label, caption };
    const svg = toSvg(qr, { margin, fg, bg, caption, label });
    codeEl.replaceChildren(svgNode(svg));
    const n = qr.size + 2 * margin;
    const s = moduleScale(px, n);
    const bytes = new TextEncoder().encode(text).length;
    $("code-info").textContent = `Version ${qr.version} · ${qr.size}×${qr.size} modules · level ${qr.ecc} · ${bytes} byte${bytes === 1 ? "" : "s"} · PNG ${n * s} px`;
    setActions(true);
  } catch (e) {
    current = null;
    codeEl.replaceChildren();
    $("code-info").textContent = "";
    err.textContent = e instanceof CapacityError ? `${e.message} Shorten it, or choose a lower error correction level.` : `Couldn't make the code: ${e instanceof Error ? e.message : e}`;
    err.hidden = false;
    setActions(false);
  }
  persist();
}

/** Parse our own SVG string into a node (no innerHTML on the page). @param {string} svg */
function svgNode(svg) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  return document.importNode(doc.documentElement, true);
}

/** @param {boolean} on */
function setActions(on) {
  for (const id of ["dl-png", "dl-svg", "copy-img", "share", "copy-payload", "print-card"]) {
    /** @type {HTMLButtonElement} */ ($(id)).disabled = !on;
  }
  $("print-card").hidden = val("kind") !== "wifi";
  $("share").hidden = !canShareFiles();
}

let pending = 0;
function scheduleUpdate() {
  cancelAnimationFrame(pending);
  pending = requestAnimationFrame(update);
}

// ─── Export ───────────────────────────────────────────────────────────────

function fileBase() {
  const kind = val("kind");
  const hint = kind === "wifi" ? val("ssid") : kind === "vcard" ? [val("first"), val("last")].join(" ") : "";
  const slug = hint.normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40);
  return `glyph-${kind}${slug ? "-" + slug : ""}`;
}

async function pngBlob() {
  if (!current) throw new Error("No code yet");
  const { margin, px, fg, bg } = look();
  return canvasToPng(toCanvas(current.qr, { margin, px, fg, bg, caption: current.caption }));
}

function svgBlob() {
  if (!current) throw new Error("No code yet");
  const { margin, px, fg, bg } = look();
  const svg = toSvg(current.qr, { margin, px, fg, bg, caption: current.caption, label: current.label });
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`], { type: "image/svg+xml" });
}

/** @param {Blob} blob @param {string} name */
function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** @param {string} msg */
const status = (msg) => ($("make-status").textContent = msg);

function canShareFiles() {
  try {
    const f = new File([new Uint8Array(1)], "x.png", { type: "image/png" });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

/** @param {string} text */
async function copyText(text) {
  await navigator.clipboard.writeText(text);
}

function wireExport() {
  $("dl-png").addEventListener("click", async () => {
    download(await pngBlob(), `${fileBase()}.png`);
    status("PNG saved to your downloads.");
  });
  $("dl-svg").addEventListener("click", () => {
    download(svgBlob(), `${fileBase()}.svg`);
    status("SVG saved to your downloads.");
  });
  $("copy-img").addEventListener("click", async () => {
    try {
      if (typeof ClipboardItem === "undefined") throw new Error("unsupported");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]);
      status("Image copied. Paste it into a document or message.");
    } catch {
      status("This browser won't copy images. Use Download PNG instead.");
    }
  });
  $("copy-payload").addEventListener("click", async () => {
    try {
      await copyText(current?.text ?? "");
      status("Text copied.");
    } catch {
      status("Couldn't copy. Select the text and copy it by hand.");
    }
  });
  $("share").addEventListener("click", async () => {
    if (!current) return;
    const file = new File([await pngBlob()], `${fileBase()}.png`, { type: "image/png" });
    try {
      await navigator.share({ files: [file], title: "QR code" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) status("Sharing didn't work here. Use Download PNG instead.");
    }
  });
  $("print-card").addEventListener("click", printWifiCard);
}

function printWifiCard() {
  if (!current || val("kind") !== "wifi") return;
  const { margin } = look();
  // Always black on white for print, whatever the screen colors.
  $("wifi-card-code").replaceChildren(svgNode(toSvg(current.qr, { margin, fg: "#000000", bg: "#ffffff", label: current.label })));
  $("wifi-card-ssid").textContent = val("ssid");
  const open = val("security") === "nopass";
  $("wifi-card-pass-label").hidden = open;
  $("wifi-card-pass").hidden = open;
  $("wifi-card-pass").textContent = val("password");
  document.body.classList.add("printing-card");
  const done = () => document.body.classList.remove("printing-card");
  window.addEventListener("afterprint", done, { once: true });
  window.print();
}

// ─── Tabs ─────────────────────────────────────────────────────────────────

const tabs = /** @type {HTMLButtonElement[]} */ (Array.from(document.querySelectorAll('[role="tab"]')));

/** @param {HTMLButtonElement} tab @param {boolean} [focus] */
function selectTab(tab, focus = false) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    $(/** @type {string} */ (t.getAttribute("aria-controls"))).hidden = !on;
  }
  if (focus) tab.focus();
  if (tab.id !== "tab-read") stopCamera();
}

function wireTabs() {
  for (const t of tabs) {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(t);
      const next = e.key === "ArrowRight" ? tabs[(i + 1) % tabs.length] : e.key === "ArrowLeft" ? tabs[(i - 1 + tabs.length) % tabs.length] : e.key === "Home" ? tabs[0] : e.key === "End" ? tabs[tabs.length - 1] : null;
      if (next) {
        e.preventDefault();
        selectTab(next, true);
      }
    });
  }
}

// ─── Read ─────────────────────────────────────────────────────────────────

/** @type {import("./scan.js").Detector | null} */
let detector = null;
/** @type {{ stop: () => void } | null} */
let camera = null;

function stopCamera() {
  camera?.stop();
  camera = null;
  $("camera").hidden = true;
}

/** @param {string} msg */
function readError(msg) {
  const e = $("read-error");
  e.textContent = msg;
  e.hidden = !msg;
}

/** @param {string} tag @param {string} text @param {string} [cls] */
function el(tag, text, cls) {
  const n = document.createElement(tag);
  n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

/**
 * Show what a code says, as friendly fields. Links are shown, never opened.
 * @param {string} text
 */
export function showResult(text) {
  readError("");
  const parsed = P.parsePayload(text);
  $("result").hidden = false;
  $("result-title").textContent = parsed.title;
  $("result-raw").textContent = text;

  const link = $("result-link");
  const open = /** @type {HTMLAnchorElement} */ ($("open-link"));
  if (parsed.url) {
    const u = parsed.url;
    link.hidden = false;
    const host = $("result-host");
    host.replaceChildren(el("mark", u.host));
    $("result-href").replaceChildren(document.createTextNode(u.before), el("mark", u.host), document.createTextNode(u.after));
    $("result-warnings").replaceChildren(...u.warnings.map((w) => el("li", w)));
    open.hidden = false;
    open.href = u.href;
    open.textContent = `Open ${u.host}`;
  } else {
    link.hidden = true;
    open.hidden = true;
    open.removeAttribute("href");
  }

  const dl = $("result-fields");
  dl.replaceChildren(
    ...parsed.fields.map((f) => {
      const row = document.createElement("div");
      const dd = document.createElement("dd");
      const value = el("span", f.secret ? "•".repeat(Math.min(12, Math.max(6, f.value.length))) : f.value, f.mono ? "mono" : "");
      dd.append(value);
      if (f.secret) {
        const b = /** @type {HTMLButtonElement} */ (el("button", "Show", "btn small"));
        b.type = "button";
        b.setAttribute("aria-pressed", "false");
        b.setAttribute("aria-label", `Show ${f.label.toLowerCase()}`);
        b.addEventListener("click", () => {
          const shown = b.getAttribute("aria-pressed") === "true";
          value.textContent = shown ? "•".repeat(Math.min(12, Math.max(6, f.value.length))) : f.value;
          b.setAttribute("aria-pressed", String(!shown));
          b.textContent = shown ? "Show" : "Hide";
        });
        const c = /** @type {HTMLButtonElement} */ (el("button", "Copy", "btn small"));
        c.type = "button";
        c.setAttribute("aria-label", `Copy ${f.label.toLowerCase()}`);
        c.addEventListener("click", () => copyText(f.value).then(() => (c.textContent = "Copied"), () => (c.textContent = "Couldn't copy")));
        dd.append(b, c);
      }
      row.append(el("dt", f.label), dd);
      return row;
    }),
  );
  dl.hidden = parsed.fields.length === 0;
  const copy = $("copy-result");
  copy.textContent = "Copy text";
  copy.onclick = () => copyText(text).then(() => (copy.textContent = "Copied"), () => (copy.textContent = "Couldn't copy"));
  $("result-title").focus?.();
}

/** @param {Blob} file */
async function readImage(file) {
  if (!detector) return;
  if (!file.type.startsWith("image/")) {
    readError("That isn't a picture. Choose a PNG, JPEG or other image.");
    return;
  }
  try {
    const text = await readFile(detector, file);
    if (text == null) readError("No QR code found in that picture. Try a sharper, closer, straight-on photo.");
    else showResult(text);
  } catch (e) {
    readError(`Couldn't open that picture (${e instanceof Error ? e.message : e}).`);
  }
}

async function wireRead() {
  const support = $("support");
  const result = await getDetector();
  const startBtn = /** @type {HTMLButtonElement} */ ($("scan-start"));
  const fileInput = /** @type {HTMLInputElement} */ ($("file"));
  if (!result.ok) {
    support.textContent = result.reason;
    support.classList.add("missing");
    startBtn.disabled = true;
    fileInput.disabled = true;
    $("file-label").setAttribute("aria-disabled", "true");
    $("drop-hint").hidden = true;
    return;
  }
  detector = result.detector;
  support.textContent = "Codes are read by this browser, on this device. Links are shown, never opened for you.";

  startBtn.addEventListener("click", async () => {
    readError("");
    stopCamera();
    $("camera").hidden = false;
    $("camera-status").textContent = "Point the camera at a code.";
    try {
      camera = await startCamera(/** @type {import("./scan.js").Detector} */ (detector), /** @type {HTMLVideoElement} */ ($("video")), (text) => {
        camera = null;
        $("camera").hidden = true;
        showResult(text);
      });
    } catch (e) {
      $("camera").hidden = true;
      const name = e instanceof DOMException ? e.name : "";
      readError(
        name === "NotAllowedError" ? "Camera permission was turned down. Allow the camera for this page in the browser's site settings, or open an image instead." :
        name === "NotFoundError" ? "No camera found. Open an image instead." :
        `The camera didn't start (${e instanceof Error ? e.message : e}).`,
      );
    }
  });
  $("scan-stop").addEventListener("click", stopCamera);
  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    if (f) readImage(f);
    fileInput.value = "";
  });
  const panel = $("panel-read");
  panel.addEventListener("dragover", (e) => {
    e.preventDefault();
    panel.classList.add("dragging");
  });
  panel.addEventListener("dragleave", () => panel.classList.remove("dragging"));
  panel.addEventListener("drop", (e) => {
    e.preventDefault();
    panel.classList.remove("dragging");
    const f = e.dataTransfer?.files?.[0];
    if (f) readImage(f);
  });
  document.addEventListener("paste", (e) => {
    if (panel.hidden) return;
    const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
    if (f) readImage(f);
  });
}

// ─── Start ────────────────────────────────────────────────────────────────

function init() {
  $("boot-error").remove();
  $("version").textContent = `v${APP_VERSION}`;
  const settings = load(SETTINGS_KEY);
  if (settings && typeof settings === "object") restore(settings);
  const contents = settings?.remember ? load(CONTENTS_KEY) : null;
  if (contents && typeof contents === "object") restore(contents);

  // The options sit outside the <form> element (for the phone layout) but
  // belong to it through form="make-form", so listen on both.
  for (const target of [form, $("options")]) {
    target.addEventListener("input", scheduleUpdate);
    target.addEventListener("change", scheduleUpdate);
  }
  form.addEventListener("submit", (e) => e.preventDefault());
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll("[data-reveal]"))) {
    b.addEventListener("click", () => {
      const input = /** @type {HTMLInputElement} */ (field(/** @type {string} */ (b.dataset.reveal)));
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      b.textContent = show ? "Hide" : "Show";
      b.setAttribute("aria-pressed", String(show));
    });
  }
  wireExport();
  wireTabs();
  wireRead();
  update();
  if (location.hash === "#read") selectTab($("tab-read"));

  if ("serviceWorker" in navigator && location.protocol !== "file:" && !new URLSearchParams(location.search).has("nosw")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();
