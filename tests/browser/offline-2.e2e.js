/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// Offline, step 2: the runner has stopped the server and reloaded. The app
// must load and make codes from the service worker's cache alone.
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: ok ? undefined : detail });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  check("the page is served by the service worker", !!navigator.serviceWorker.controller);
  await sleep(200);
  check("app loads offline", !document.getElementById("boot-error"));
  const form = document.getElementById("make-form");
  for (const r of form.elements.namedItem("kind")) r.checked = r.value === "text";
  form.elements.namedItem("text").value = "Made offline";
  form.dispatchEvent(new Event("input", { bubbles: true }));
  await sleep(100);
  check("makes a code offline", document.querySelector("#code svg") && document.getElementById("payload").textContent === "Made offline");
  return results;
})();
