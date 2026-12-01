/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import * as p from "../../src/qr/payloads.js";

test("Wi-Fi: escapes \\ ; , : and \"", () => {
  assert.equal(p.escapeWifi('a\\b;c,d:e"f'), 'a\\\\b\\;c\\,d\\:e\\"f');
  assert.equal(p.wifiPayload({ ssid: "Home", password: "secret" }), "WIFI:T:WPA;S:Home;P:secret;H:false;;");
  assert.equal(
    p.wifiPayload({ ssid: 'Café "5G"; guest', password: "p:a,s;s\\w", hidden: true }),
    'WIFI:T:WPA;S:Café \\"5G\\"\\; guest;P:p\\:a\\,s\\;s\\\\w;H:true;;',
  );
  assert.equal(p.wifiPayload({ ssid: "Open", security: "nopass", password: "ignored" }), "WIFI:T:nopass;S:Open;H:false;;");
  assert.equal(p.wifiPayload({ ssid: "Old", security: "WEP", password: "12345" }), "WIFI:T:WEP;S:Old;P:12345;H:false;;");
});

test("Wi-Fi: parsing undoes the escaping", () => {
  const ssid = 'Café "5G"; guest, 2:4';
  const password = "p:a,s;s\\w\"";
  const back = p.parseWifi(p.wifiPayload({ ssid, password, hidden: true }));
  assert.deepEqual(back, { ssid, password, security: "WPA", hidden: true });
  assert.equal(p.parseWifi("WIFI:S:Open;T:nopass;;")?.security, "None");
  assert.equal(p.parseWifi("hello"), null);
  const parsed = p.parsePayload(p.wifiPayload({ ssid: "Home", password: "pw" }));
  assert.equal(parsed.kind, "wifi");
  assert.deepEqual(parsed.fields.find((f) => f.label === "Password"), { label: "Password", value: "pw", secret: true, mono: true });
});

test("vCard 3.0: structure and escaping", () => {
  const card = p.vcardPayload({ first: "Ada", last: "Lovelace, Countess", org: "Analytical; Engines", phone: "+44 20 7946 0000", email: "ada@example.com", note: "Line 1\nLine 2 \\ end", city: "London" });
  const lines = card.split("\r\n");
  assert.equal(lines[0], "BEGIN:VCARD");
  assert.equal(lines[1], "VERSION:3.0");
  assert.equal(lines.at(-1), "END:VCARD");
  assert.ok(lines.includes("N:Lovelace\\, Countess;Ada;;;"));
  assert.ok(lines.includes("FN:Ada Lovelace\\, Countess"));
  assert.ok(lines.includes("ORG:Analytical\\; Engines"));
  assert.ok(lines.includes("TEL;TYPE=CELL:+44 20 7946 0000"));
  assert.ok(lines.includes("NOTE:Line 1\\nLine 2 \\\\ end"));
  assert.ok(lines.includes("ADR;TYPE=WORK:;;;London;;;"));
  assert.ok(!card.includes("\n\n"));
  assert.equal(p.escapeVcard("a,b;c\\d\r\ne"), "a\\,b\\;c\\\\d\\ne");
});

test("vCard: parsing back to friendly fields", () => {
  const card = p.vcardPayload({ first: "Ada", last: "Lovelace", phone: "+1 555 0100", url: "example.com", note: "Hi, there\nBye" });
  const parsed = p.parsePayload(card);
  assert.equal(parsed.kind, "vcard");
  const f = Object.fromEntries(parsed.fields.map((x) => [x.label, x.value]));
  assert.equal(f.Name, "Ada Lovelace");
  assert.equal(f.Phone, "+1 555 0100");
  assert.equal(f.Note, "Hi, there\nBye");
  assert.equal(parsed.url?.host, "example.com");
  // Folded lines are joined.
  const folded = p.parseVcard("BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Very Long\r\n  Name\r\nEND:VCARD");
  assert.equal(folded?.fields[0].value, "Very Long Name");
});

test("email, phone and SMS", () => {
  assert.equal(p.mailtoPayload({ to: "a@example.com", subject: "Hi & bye", body: "Line 1\nLine 2" }), "mailto:a@example.com?subject=Hi%20%26%20bye&body=Line%201%0D%0ALine%202");
  assert.equal(p.mailtoPayload({ to: "a@example.com" }), "mailto:a@example.com");
  const m = p.parsePayload("mailto:a@example.com?subject=Hi%20%26%20bye&body=x");
  assert.deepEqual(m.fields, [{ label: "To", value: "a@example.com" }, { label: "Subject", value: "Hi & bye" }, { label: "Message", value: "x" }]);
  assert.equal(p.telPayload(" +1 (555) 010-0199 "), "tel:+15550100199");
  assert.equal(p.smsPayload({ number: "+1 555 0100", message: "On my way: 5 min" }), "SMSTO:+15550100:On my way: 5 min");
  const s = p.parsePayload("SMSTO:+15550100:On my way: 5 min");
  assert.equal(s.kind, "sms");
  assert.equal(s.fields[1].value, "On my way: 5 min");
  assert.equal(p.parsePayload("tel:+15550100").kind, "phone");
});

test("URLs: scheme added when missing, host picked out, tricks flagged", () => {
  assert.equal(p.urlPayload("example.com/a"), "https://example.com/a");
  assert.equal(p.urlPayload("localhost:8080/x"), "https://localhost:8080/x");
  assert.equal(p.urlPayload("http://example.com"), "http://example.com");
  assert.equal(p.urlPayload("  "), "");

  const u = p.describeUrl("https://shop.example.co.uk/path?q=1#top");
  assert.ok(u);
  assert.equal(u.host, "shop.example.co.uk");
  assert.equal(u.before + u.host + u.after, "https://shop.example.co.uk/path?q=1#top");
  assert.deepEqual(u.warnings, []);

  const trick = p.describeUrl("https://paypal.com@evil.example/login");
  assert.equal(trick?.host, "evil.example");
  assert.ok(trick?.warnings.some((w) => w.includes("paypal.com@")));

  const idn = p.describeUrl("https://аpple.com/"); // Cyrillic а
  assert.ok(idn?.host.startsWith("xn--"));
  assert.ok(idn?.warnings.some((w) => /international/.test(w)));

  assert.ok(p.describeUrl("http://192.168.1.1:8080/")?.warnings.length === 2);
  assert.equal(p.describeUrl("ftp://example.com"), null);
  assert.equal(p.parsePayload("https://example.com").kind, "url");
  assert.equal(p.parsePayload("just words").kind, "text");
});
