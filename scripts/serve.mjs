/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// Local static server, Node built-ins only.
//   node scripts/serve.mjs            http://localhost:5185 (this computer only)
//   node scripts/serve.mjs --https    https on your LAN for phones; run make-cert.mjs first
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CERT_DIR = path.join(ROOT, ".cert");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".md": "text/plain; charset=utf-8",
};

/**
 * @param {{ lan?: boolean }} opts
 * @returns {http.RequestListener}
 */
export function handler({ lan = false } = {}) {
  return (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    let rel;
    try {
      rel = decodeURIComponent(url.pathname);
    } catch {
      return send(res, 400, "Bad request");
    }
    // The local CA's public certificate (never its key), so a phone can trust
    // this server once. See scripts/make-cert.mjs.
    if (rel === "/local-ca.crt") {
      const ca = path.join(CERT_DIR, "ca.pem");
      if (!fs.existsSync(ca)) return send(res, 404, "No local CA yet. Run: node scripts/make-cert.mjs");
      res.writeHead(200, {
        "Content-Type": "application/x-x509-ca-cert",
        "Content-Disposition": 'attachment; filename="glyph-local-ca.crt"',
        "Cache-Control": "no-store",
      });
      return res.end(fs.readFileSync(ca));
    }
    const file = path.resolve(ROOT, "." + (rel.endsWith("/") ? rel + "index.html" : rel));
    const inside = path.relative(ROOT, file);
    const parts = inside.split(path.sep);
    // Stay inside the project and never serve dotfiles (.cert, .git, ...).
    if (inside.startsWith("..") || path.isAbsolute(inside) || parts.some((p) => p.startsWith("."))) {
      return send(res, 404, "Not found");
    }

    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) return send(res, 404, "Not found");
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": stat.size,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      });
      fs.createReadStream(file).pipe(res);
    });
  };
}

/** @param {http.ServerResponse} res @param {number} code @param {string} body */
function send(res, code, body) {
  res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(body);
}

/**
 * @param {{ port?: number, host?: string, https?: boolean }} opts
 * @returns {Promise<http.Server>}
 */
export function startServer({ port = 5185, host = "127.0.0.1", https: useHttps = false } = {}) {
  const lan = host !== "127.0.0.1" && host !== "localhost";
  let server;
  if (useHttps) {
    const key = path.join(CERT_DIR, "key.pem");
    const cert = path.join(CERT_DIR, "cert.pem");
    if (!fs.existsSync(key) || !fs.existsSync(cert)) {
      throw new Error("No certificate yet. Run: node scripts/make-cert.mjs");
    }
    server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, handler({ lan }));
  } else {
    server = http.createServer(handler({ lan }));
  }
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}

export function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => /** @type {os.NetworkInterfaceInfo} */ (a).address);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const useHttps = process.argv.includes("--https");
  const portArg = process.argv.find((a) => a.startsWith("--port="));
  const port = portArg ? Number(portArg.split("=")[1]) : process.env.PORT ? Number(process.env.PORT) : useHttps ? 5485 : 5185;
  // HTTPS mode is for phones, so it listens on the LAN; plain HTTP stays on this computer.
  const host = useHttps ? "0.0.0.0" : "127.0.0.1";
  try {
    await startServer({ port, host, https: useHttps });
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === "EADDRINUSE") {
      const url = `${useHttps ? "https" : "http"}://localhost:${port}/`;
      console.error(`Port ${port} is already in use. The app may already be running at ${url}`);
      console.error(`To use another port: node scripts/serve.mjs --port=${port + 1}${useHttps ? " --https" : ""}`);
      if (process.argv.includes("--open")) openBrowser(url);
    } else {
      console.error(err instanceof Error ? err.message : err);
    }
    process.exit(1);
  }
  if (useHttps) {
    console.log(`Serving on your local network (HTTPS):`);
    for (const ip of lanAddresses()) console.log(`  https://${ip}:${port}/`);
    console.log(`  https://localhost:${port}/`);
    console.log("On the phone, use the same Wi-Fi. The first time, open /local-ca.crt on one of these");
    console.log("addresses and trust it (README: \"Trust the local certificate\"), so the app can install");
    console.log("and work offline. Or just accept the certificate warning to try it without offline support.");
  } else {
    console.log(`Serving on this computer only: http://localhost:${port}/`);
    console.log("For phones, use: node scripts/serve.mjs --https");
  }
  console.log("Ctrl+C to stop.");
  if (process.argv.includes("--open")) openBrowser(`${useHttps ? "https" : "http"}://localhost:${port}/`);
}

/** Open the default browser, now that the server is listening. @param {string} url */
function openBrowser(url) {
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] :
    process.platform === "darwin" ? ["open", [url]] :
    ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {
    console.log(`Open ${url} in your browser.`);
  }).unref();
}
