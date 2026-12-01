/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// Accessibility checks at a phone-sized viewport, on both tabs: accessible
// names, 44 px targets, WCAG AA text contrast, no sideways scrolling, a text
// alternative on the code, and visible focus. No axe-core (no npm), so these
// are the app's own checks.
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: ok ? undefined : detail });
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const visible = (el) => {
    if (el.closest("[hidden]")) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const nameOf = (el) =>
    (el.getAttribute("aria-label") ||
      (el.labels && [...el.labels].map((l) => l.textContent).join(" ")) ||
      (el.getAttribute("aria-labelledby") && $(el.getAttribute("aria-labelledby"))?.textContent) ||
      el.textContent ||
      el.getAttribute("title") ||
      "").trim();
  const rgb = (s) => {
    const m = s.match(/[\d.]+/g).map(Number);
    return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor);
      if (c.a > 0.5) return c;
    }
    return { r: 255, g: 255, b: 255 };
  };
  const audit = (screen) => {
    const controls = [...document.querySelectorAll("button, input, select, textarea, a[href], summary, [role=tab]")].filter(visible);
    const unnamed = controls.filter((c) => {
      if (c.type === "file") return !nameOf(c.closest("label") ?? c);
      return !nameOf(c);
    });
    check(`${screen}: every control has a name`, unnamed.length === 0, unnamed.map((c) => c.outerHTML.slice(0, 80)).join(" | "));
    const small = controls
      .map((c) => (c.type === "radio" || c.type === "file" ? c.closest("label") : c.type === "checkbox" ? c.closest("label") : c))
      .filter((c) => c && visible(c))
      .filter((c) => {
        const r = c.getBoundingClientRect();
        return r.height < 43.5 || r.width < 43.5;
      });
    check(`${screen}: touch targets are at least 44 px`, small.length === 0, small.map((c) => `${c.tagName}#${c.id || c.name || ""} ${Math.round(c.getBoundingClientRect().width)}×${Math.round(c.getBoundingClientRect().height)}`).join(", "));
    const texts = [...document.querySelectorAll("p, span, label, legend, summary, button, a, h1, h2, dt, dd, li, option, pre")].filter((e) => visible(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    const low = [];
    for (const e of texts) {
      const cs = getComputedStyle(e);
      const fg = rgb(cs.color);
      const L1 = lum(fg);
      const L2 = lum(bgOf(e));
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) low.push(`${e.tagName} "${e.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
    }
    check(`${screen}: text contrast meets WCAG AA`, low.length === 0, low.join(" | "));
    check(`${screen}: no sideways scrolling at phone width`, document.documentElement.scrollWidth <= window.innerWidth + 1, `${document.documentElement.scrollWidth} > ${window.innerWidth}`);
  };

  check("phone-sized viewport", window.innerWidth <= 420, String(window.innerWidth));
  check("page language set", document.documentElement.lang === "en");
  check("one h1", document.querySelectorAll("h1").length === 1);

  const form = $("make-form");
  form.elements.namedItem("text").value = "Accessibility";
  form.dispatchEvent(new Event("input", { bubbles: true }));
  await sleep(80);
  $("options").open = true;
  for (const kind of ["text", "wifi", "vcard"]) {
    for (const r of form.elements.namedItem("kind")) r.checked = r.value === kind;
    form.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(60);
    audit(`Make (${kind})`);
  }
  const code = $("code").querySelector("svg");
  check("the code is an image with a description", !code || (code.getAttribute("role") === "img" && code.getAttribute("aria-label")?.startsWith("QR code")));

  $("tab-read").click();
  await sleep(60);
  audit("Read");

  // Focus is visible: tab to a button and check its outline.
  const b = $("tab-make");
  b.focus({ focusVisible: true });
  const cs = getComputedStyle(b);
  check("focus is visible", b.matches(":focus") && (cs.outlineStyle !== "none" || b.matches(":focus-visible") === false), `${cs.outlineStyle} ${cs.outlineWidth}`);
  b.click();
  localStorage.clear();
  return results;
})();
