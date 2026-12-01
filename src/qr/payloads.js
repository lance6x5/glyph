/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// What goes inside a code: builders for each kind (text, URL, Wi-Fi, contact,
// email, phone, SMS) and a parser that turns scanned text back into friendly
// fields. Pure module (no DOM).

/** @typedef {"text" | "url" | "wifi" | "vcard" | "email" | "phone" | "sms"} Kind */
/** @typedef {{ label: string, value: string, secret?: boolean, mono?: boolean }} Field */
/**
 * @typedef {object} Parsed
 * @property {Kind} kind
 * @property {string} title what it is, in words
 * @property {Field[]} fields
 * @property {UrlInfo} [url] for links (and the URL field of a contact)
 */
/**
 * @typedef {object} UrlInfo
 * @property {string} href the full text, as scanned
 * @property {string} scheme e.g. "https:"
 * @property {string} host the full host name, punycode for international names
 * @property {string} before text before the host (scheme, "//", any user info)
 * @property {string} after text after the host (port, path, query, fragment)
 * @property {string[]} warnings things to check before opening it
 */

// ─── Wi-Fi ─────────────────────────────────────────────────────────────────

/** Backslash-escape the characters the Wi-Fi format reserves: \ ; , : " @param {string} s */
export function escapeWifi(s) {
  return s.replace(/[\\;,:"]/g, (c) => "\\" + c);
}

/**
 * @param {{ ssid: string, password?: string, security?: "WPA" | "WEP" | "nopass", hidden?: boolean }} w
 */
export function wifiPayload({ ssid, password = "", security = "WPA", hidden = false }) {
  const pass = security === "nopass" ? "" : `P:${escapeWifi(password)};`;
  return `WIFI:T:${security};S:${escapeWifi(ssid)};${pass}H:${hidden ? "true" : "false"};;`;
}

/**
 * Split on a separator that isn't backslash-escaped, and unescape the parts.
 * @param {string} s @param {string} sep
 */
function splitEscaped(s, sep) {
  /** @type {string[]} */
  const out = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length) {
      cur += s[++i];
    } else if (c === sep) {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

/** @param {string} text */
export function parseWifi(text) {
  if (!/^WIFI:/i.test(text)) return null;
  /** @type {Record<string, string>} */
  const f = {};
  for (const part of splitEscaped(text.slice(5), ";")) {
    const m = /^([A-Za-z]+):([\s\S]*)$/.exec(part);
    if (m) f[m[1].toUpperCase()] = m[2];
  }
  if (f.S == null) return null;
  return {
    ssid: f.S,
    password: f.P ?? "",
    security: (f.T || "nopass").toUpperCase() === "NOPASS" ? "None" : (f.T || "").toUpperCase(),
    hidden: /^true$/i.test(f.H ?? ""),
  };
}

// ─── Contact (vCard 3.0, RFC 2426) ─────────────────────────────────────────

/** Escape a vCard text value: backslash, comma, semicolon, newline. @param {string} s */
export function escapeVcard(s) {
  return s.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * @typedef {object} Contact
 * @property {string} [first]
 * @property {string} [last]
 * @property {string} [org]
 * @property {string} [title]
 * @property {string} [phone]
 * @property {string} [email]
 * @property {string} [url]
 * @property {string} [street]
 * @property {string} [city]
 * @property {string} [region]
 * @property {string} [postcode]
 * @property {string} [country]
 * @property {string} [note]
 */

/** @param {Contact} c */
export function vcardPayload(c) {
  const v = (/** @type {string | undefined} */ s) => escapeVcard((s ?? "").trim());
  const first = (c.first ?? "").trim();
  const last = (c.last ?? "").trim();
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${v(last)};${v(first)};;;`, `FN:${escapeVcard([first, last].filter(Boolean).join(" ") || (c.org ?? "").trim())}`];
  if (c.org?.trim()) lines.push(`ORG:${v(c.org)}`);
  if (c.title?.trim()) lines.push(`TITLE:${v(c.title)}`);
  if (c.phone?.trim()) lines.push(`TEL;TYPE=CELL:${v(c.phone)}`);
  if (c.email?.trim()) lines.push(`EMAIL;TYPE=INTERNET:${v(c.email)}`);
  if (c.url?.trim()) lines.push(`URL:${v(c.url)}`);
  if ([c.street, c.city, c.region, c.postcode, c.country].some((s) => s?.trim())) {
    lines.push(`ADR;TYPE=WORK:;;${v(c.street)};${v(c.city)};${v(c.region)};${v(c.postcode)};${v(c.country)}`);
  }
  if (c.note?.trim()) lines.push(`NOTE:${v(c.note)}`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

/** Undo vCard text escaping. @param {string} s */
function unescapeVcard(s) {
  return s.replace(/\\([\\,;nN])/g, (_m, c) => (c === "n" || c === "N" ? "\n" : c));
}

/** @param {string} text */
export function parseVcard(text) {
  if (!/^BEGIN:VCARD/i.test(text.trim())) return null;
  // Unfold continuation lines (a line starting with a space or tab).
  const lines = text.replace(/\r\n|\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  /** @type {{ name: string, params: string, value: string }[]} */
  const props = [];
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon);
    const [name, ...params] = key.split(";");
    props.push({ name: name.replace(/^item\d+\./i, "").toUpperCase(), params: params.join(";"), value: line.slice(colon + 1) });
  }
  const get = (/** @type {string} */ n) => props.filter((p) => p.name === n);
  const fn = get("FN")[0]?.value;
  const n = get("N")[0]?.value;
  let name = fn ? unescapeVcard(fn) : "";
  if (!name && n) {
    const [last = "", first = ""] = splitEscaped(n, ";");
    name = [first, last].filter(Boolean).join(" ");
  }
  /** @type {Field[]} */
  const fields = [];
  if (name) fields.push({ label: "Name", value: name });
  for (const p of get("ORG")) fields.push({ label: "Organization", value: splitEscaped(p.value, ";").filter(Boolean).join(", ") });
  for (const p of get("TITLE")) fields.push({ label: "Title", value: unescapeVcard(p.value) });
  for (const p of get("TEL")) fields.push({ label: "Phone", value: unescapeVcard(p.value), mono: true });
  for (const p of get("EMAIL")) fields.push({ label: "Email", value: unescapeVcard(p.value) });
  for (const p of get("URL")) fields.push({ label: "Website", value: unescapeVcard(p.value) });
  for (const p of get("ADR")) {
    const parts = splitEscaped(p.value, ";").map((s) => s.trim()).filter(Boolean);
    if (parts.length) fields.push({ label: "Address", value: parts.join(", ") });
  }
  for (const p of get("NOTE")) fields.push({ label: "Note", value: unescapeVcard(p.value) });
  const urlProp = get("URL")[0];
  return { fields, url: urlProp ? unescapeVcard(urlProp.value) : undefined };
}

// ─── Email, phone, SMS, URL ───────────────────────────────────────────────

/** @param {{ to: string, subject?: string, body?: string }} m */
export function mailtoPayload({ to, subject = "", body = "" }) {
  const q = [];
  if (subject) q.push(`subject=${encodeURIComponent(subject)}`);
  if (body) q.push(`body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`);
  const addr = to.trim().split(/\s*,\s*/).filter(Boolean).map((a) => encodeURIComponent(a).replace(/%40/g, "@")).join(",");
  return `mailto:${addr}${q.length ? "?" + q.join("&") : ""}`;
}

/** Keep only what a dialer understands: digits, a leading +, and * # , ; @param {string} n */
export function cleanPhone(n) {
  const t = n.trim();
  return (t.startsWith("+") ? "+" : "") + t.replace(/[^0-9*#,;]/g, "");
}

/** @param {string} number */
export const telPayload = (number) => `tel:${cleanPhone(number)}`;

/** SMSTO is the form phone scanners widely understand. @param {{ number: string, message?: string }} s */
export const smsPayload = ({ number, message = "" }) => `SMSTO:${cleanPhone(number)}:${message}`;

/**
 * A link as typed: add https:// when there's no scheme, otherwise keep it.
 * @param {string} s
 */
export function urlPayload(s) {
  const t = s.trim();
  if (!t) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^:/]+:\d+(\/|$)/.test(t)) return t;
  return `https://${t}`;
}

/**
 * Break a link into the parts to show, with the full host picked out, and
 * note anything that's often used to disguise where a link goes.
 * @param {string} text
 * @returns {UrlInfo | null}
 */
export function describeUrl(text) {
  const t = text.trim();
  if (!/^https?:\/\//i.test(t)) return null;
  /** @type {URL} */
  let u;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  if (!u.hostname) return null;
  /** @type {string[]} */
  const warnings = [];
  const m = /^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*)([\s\S]*)$/i.exec(t);
  const authority = m ? m[2] : u.host;
  const at = authority.lastIndexOf("@");
  const userinfo = at >= 0 ? authority.slice(0, at + 1) : "";
  if (userinfo) warnings.push(`It has "${userinfo}" before the site name. Links use that to look like another site: this one goes to ${u.hostname}.`);
  if (u.hostname.split(".").some((l) => l.startsWith("xn--"))) {
    warnings.push("The site name uses international letters, shown here in its plain (punycode) form. Look-alike letters can imitate a familiar name.");
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.hostname) || u.hostname.startsWith("[")) warnings.push("It goes to a bare IP address, not a named site.");
  if (u.protocol === "http:") warnings.push("It isn't encrypted (http, not https).");
  const hostPart = authority.slice(at + 1);
  // Show the host in canonical form (lowercase, punycode) so look-alikes stand out.
  const portMatch = /:(\d+)$/.exec(hostPart);
  return {
    href: t,
    scheme: u.protocol,
    before: (m ? m[1] : u.protocol + "//") + userinfo,
    host: u.hostname,
    after: (portMatch ? portMatch[0] : "") + (m ? m[3] : u.pathname + u.search + u.hash),
    warnings,
  };
}

// ─── Parse anything scanned ───────────────────────────────────────────────

/**
 * Turn decoded text into friendly fields. Never acts on it.
 * @param {string} text
 * @returns {Parsed}
 */
export function parsePayload(text) {
  const wifi = parseWifi(text);
  if (wifi) {
    /** @type {Field[]} */
    const fields = [
      { label: "Network name", value: wifi.ssid },
      { label: "Security", value: wifi.security || "Not stated" },
    ];
    if (wifi.password) fields.push({ label: "Password", value: wifi.password, secret: true, mono: true });
    if (wifi.hidden) fields.push({ label: "Hidden network", value: "Yes" });
    return { kind: "wifi", title: "Wi-Fi network", fields };
  }
  const vc = parseVcard(text);
  if (vc) {
    const url = vc.url ? describeUrl(urlPayload(vc.url)) ?? undefined : undefined;
    return { kind: "vcard", title: "Contact card", fields: vc.fields, url };
  }
  if (/^mailto:/i.test(text)) {
    const [addr, query = ""] = text.slice(7).split("?");
    const params = new URLSearchParams(query.replace(/\+/g, "%2B"));
    /** @type {Field[]} */
    const fields = [{ label: "To", value: safeDecode(addr) }];
    for (const [k, v] of params) {
      const label = { subject: "Subject", body: "Message", cc: "Cc", bcc: "Bcc", to: "To" }[k.toLowerCase()];
      if (label) fields.push({ label, value: v });
    }
    return { kind: "email", title: "Email", fields };
  }
  if (/^tel:/i.test(text)) return { kind: "phone", title: "Phone number", fields: [{ label: "Number", value: safeDecode(text.slice(4)), mono: true }] };
  const sms = /^SMSTO:([^:]*):?([\s\S]*)$/i.exec(text) ?? /^sms:([^?]*)\??(?:body=)?([\s\S]*)$/i.exec(text);
  if (sms) {
    /** @type {Field[]} */
    const fields = [{ label: "To", value: safeDecode(sms[1]), mono: true }];
    if (sms[2]) fields.push({ label: "Message", value: /^sms:/i.test(text) ? safeDecode(sms[2]) : sms[2] });
    return { kind: "sms", title: "Text message", fields };
  }
  const url = describeUrl(text);
  if (url) return { kind: "url", title: "Link", fields: [], url };
  return { kind: "text", title: "Text", fields: [{ label: "Text", value: text }] };
}

/** @param {string} s */
function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
