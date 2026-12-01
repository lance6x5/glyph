/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// The app page, driven like a person would: pick a type, type, watch the
// preview, check what's stored, and show a scanned result. Resolves to results.
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: ok ? undefined : detail });
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const form = $("make-form");
  const set = async (name, value) => {
    const el = form.elements.namedItem(name);
    if (el instanceof RadioNodeList) {
      for (const r of el) r.checked = r.value === value;
      el[0].dispatchEvent(new Event("change", { bubbles: true }));
    } else if (el.type === "checkbox") {
      el.checked = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await sleep(60);
  };
  const svg = () => $("code").querySelector("svg");
  const { readMatrix } = await import(new URL("tests/support/read-matrix.js", location.href).href);
  const { showResult } = await import(new URL("src/app/main.js", location.href).href);
  // Read the matrix back out of the on-screen SVG's path.
  const readSvg = () => {
    const s = svg();
    const n = Number(s.getAttribute("viewBox").split(" ")[2]);
    const margin = Number(form.elements.namedItem("margin").value);
    const size = n - 2 * margin;
    const m = new Uint8Array(size * size);
    for (const run of s.querySelector("path").getAttribute("d").matchAll(/M(\d+) (\d+)h(\d+)/g)) {
      const [x, y, w] = [Number(run[1]) - margin, Number(run[2]) - margin, Number(run[3])];
      for (let k = 0; k < w; k++) m[y * size + x + k] = 1;
    }
    return readMatrix(m, size).text;
  };

  localStorage.clear();
  check("the app loaded", !$("boot-error"));
  check("empty form shows a prompt, not a code", !svg() && !$("empty").hidden);

  await set("kind", "text");
  await set("text", "Hello, Glyph");
  check("text: live preview appears", svg());
  check("text: the code reads back", readSvg() === "Hello, Glyph", readSvg());
  check("text: the code has a text alternative", svg()?.getAttribute("aria-label") === 'QR code with the text "Hello, Glyph"', svg()?.getAttribute("aria-label"));
  check("text: details line", /^Version 1 · 21×21 modules · level M · 12 bytes · PNG \d+ px$/.test($("code-info").textContent), $("code-info").textContent);

  await set("kind", "url");
  await set("url", "example.com/menu");
  check("link: https:// is added", $("payload").textContent === "https://example.com/menu");
  check("link: reads back", readSvg() === "https://example.com/menu");
  check("link: no Wi-Fi card button", $("print-card").hidden);

  await set("kind", "wifi");
  await set("ssid", 'Home; "5G"');
  await set("password", "pa:ss,w;rd");
  check("Wi-Fi: payload escaped", $("payload").textContent === 'WIFI:T:WPA;S:Home\\; \\"5G\\";P:pa\\:ss\\,w\\;rd;H:false;;', $("payload").textContent);
  check("Wi-Fi: reads back", readSvg() === $("payload").textContent);
  check("Wi-Fi: alt text names the network but not the password", /Home; "5G"/.test(svg().getAttribute("aria-label")) && !svg().getAttribute("aria-label").includes("pa:ss"));
  check("Wi-Fi: print card offered", !$("print-card").hidden);
  await set("caption", "Home 5G");
  check("caption drawn under the code", svg().querySelector("text")?.textContent === "Home 5G");
  check("caption doesn't break reading", readSvg() === $("payload").textContent);
  await set("security", "nopass");
  check("open network: password field hidden, none in the code", form.querySelector("[data-needs-password]").hidden && !$("payload").textContent.includes("P:"));
  await set("security", "WPA");

  const stored = JSON.stringify(localStorage);
  check("settings are remembered", JSON.parse(localStorage.getItem("glyph.settings.v1")).kind === "wifi");
  check("the password is NOT stored by default", !stored.includes("pa:ss") && !stored.includes("Home;"), stored);
  await set("remember", true);
  check("opting in stores contents, password included", JSON.parse(localStorage.getItem("glyph.contents.v1") ?? "{}").password === "pa:ss,w;rd");
  await set("remember", false);
  check("opting out removes them again", localStorage.getItem("glyph.contents.v1") === null);

  await set("fg", "#ffffff");
  await set("bg", "#000000");
  check("inverted colors warn", $("contrast").classList.contains("warn"), $("contrast").textContent);
  await set("fg", "#dddddd");
  await set("bg", "#ffffff");
  check("low contrast fails", $("contrast").classList.contains("fail"), $("contrast").textContent);
  await set("fg", "#14181f");
  check("dark on light is fine", $("contrast").classList.contains("ok"));
  await set("caption", "");

  await set("kind", "vcard");
  await set("first", "Ada");
  await set("last", "Lovelace");
  await set("vphone", "+44 20 7946 0000");
  check("contact: vCard 3.0", $("payload").textContent.startsWith("BEGIN:VCARD\r\nVERSION:3.0\r\nN:Lovelace;Ada;;;"));
  check("contact: reads back", readSvg() === $("payload").textContent);

  await set("kind", "email");
  await set("to", "a@example.com");
  await set("subject", "Hi there");
  check("email: mailto", $("payload").textContent === "mailto:a@example.com?subject=Hi%20there");
  await set("kind", "phone");
  await set("phone", "+1 (555) 010-0199");
  check("phone: tel", $("payload").textContent === "tel:+15550100199");
  await set("kind", "sms");
  await set("smsto", "+1 555 0100");
  await set("message", "Running late");
  check("SMS: SMSTO", $("payload").textContent === "SMSTO:+15550100:Running late");

  await set("kind", "text");
  await set("ecc", "H");
  await set("text", "x".repeat(1300));
  check("too long: a clear error, no code", !$("make-error").hidden && /Too much to fit/.test($("make-error").textContent) && !svg());
  check("too long: export buttons disabled", $("dl-png").disabled);
  await set("ecc", "M");
  check("back within capacity", svg() && $("make-error").hidden && /Version \d+/.test($("code-info").textContent));

  // Export: the PNG is a real image at whole pixels per module.
  let saved = null;
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    saved = { name: this.download, href: this.href };
  };
  await set("text", "Download me");
  await set("px", "500");
  $("dl-png").click();
  await sleep(400);
  HTMLAnchorElement.prototype.click = origClick;
  check("PNG download named and made", saved && saved.name === "glyph-text.png", JSON.stringify(saved));
  if (saved) {
    const img = new Image();
    img.src = saved.href;
    await img.decode().catch(() => {});
    check("PNG at or just under the chosen size, square", img.width <= 500 && img.width > 450 && img.width === img.height && img.width % 29 === 0, `${img.width}×${img.height}`);
  }

  // Tabs work from the keyboard.
  $("tab-make").focus();
  $("tab-make").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  check("arrow key moves to Read", $("tab-read").getAttribute("aria-selected") === "true" && !$("panel-read").hidden && $("panel-make").hidden);
  const hasBD = typeof window.BarcodeDetector === "function";
  check(
    "Read says plainly whether this browser can read codes",
    hasBD ? !$("scan-start").disabled : $("scan-start").disabled && /can't read QR codes/.test($("support").textContent),
    $("support").textContent,
  );

  // A scanned link is shown, with the host picked out, and never opened.
  const before = location.href;
  showResult("https://paypal.com@evil.example/login?x=1");
  await sleep(50);
  check("link result: host highlighted", $("result-host").textContent === "evil.example" && $("result-href").querySelector("mark")?.textContent === "evil.example");
  check("link result: the trick is called out", /paypal\.com@/.test($("result-warnings").textContent));
  check("link result: nothing opened", location.href === before && $("open-link").getAttribute("href") === "https://paypal.com@evil.example/login?x=1");
  showResult("WIFI:T:WPA;S:Cafe\\;Bar;P:se\\:cret;H:false;;");
  await sleep(50);
  const dl = $("result-fields").textContent;
  check("Wi-Fi result: friendly fields", /Network nameCafe;Bar/.test(dl) && /SecurityWPA/.test(dl), dl);
  check("Wi-Fi result: password hidden until asked", !dl.includes("se:cret"));
  $("result-fields").querySelector("button[aria-pressed]").click();
  check("Wi-Fi result: Show reveals it", $("result-fields").textContent.includes("se:cret"));
  showResult("BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Ada Lovelace\r\nTEL:+44 20\r\nEND:VCARD");
  await sleep(50);
  check("contact result", /NameAda Lovelace/.test($("result-fields").textContent) && $("result-title").textContent === "Contact card");

  $("tab-read").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  localStorage.clear();
  return results;
})();
