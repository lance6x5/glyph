/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// Offline, step 1 (online): let the service worker install and take control.
(async () => {
  const results = [];
  const check = (name, ok, detail) => results.push({ name, ok: Boolean(ok), detail: ok ? undefined : detail });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, ms = 30000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = await fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  };
  check("service worker is supported", "serviceWorker" in navigator);
  const reg = await waitFor(() => navigator.serviceWorker.getRegistration());
  check("service worker registers", reg);
  check("its scope is this folder", reg && reg.scope === new URL("./", location.href).href, reg?.scope);
  check("service worker controls the page", await waitFor(() => navigator.serviceWorker.controller));
  const keys = await caches.keys();
  check("app files are cached", keys.some((k) => k.startsWith("glyph-shell-")), keys.join(","));
  return results;
})();
