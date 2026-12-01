/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// HTTPS for testing on phones over your local network, with openssl (Git for
// Windows ships one). Makes:
//   .cert/ca.pem, ca-key.pem  a local certificate authority, made once. It can
//                             only vouch for localhost and private-network IPs
//                             (name constraints), so even if its key leaked it
//                             couldn't impersonate a real website.
//   .cert/cert.pem, key.pem   the server certificate for this computer's
//                             current IPs, signed by that CA (30 days). Rerun
//                             if your IP changes; the phone keeps trusting it.
// Install ca.pem on the phone once (open https://<ip>:5485/local-ca.crt) so
// the browser trusts the server. That's what lets the app install and work
// offline on the phone: browsers don't run service workers on pages with a
// clicked-through certificate warning.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, lanAddresses } from "./serve.mjs";

const candidates = ["openssl", "C:\\Program Files\\Git\\usr\\bin\\openssl.exe", "C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe"];
const openssl = candidates.find((bin) => {
  try {
    execFileSync(bin, ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
});
if (!openssl) {
  console.error("openssl wasn't found. Install Git for Windows (it includes openssl) or put openssl on PATH.");
  process.exit(1);
}

const dir = path.join(ROOT, ".cert");
fs.mkdirSync(dir, { recursive: true });
const p = (/** @type {string} */ f) => path.join(dir, f);
/** @param {string[]} args */
const run = (args) => execFileSync(/** @type {string} */ (openssl), args, { stdio: ["ignore", "ignore", "inherit"] });

const PRIVATE_RANGES = [
  "IP:127.0.0.0/255.0.0.0",
  "IP:10.0.0.0/255.0.0.0",
  "IP:172.16.0.0/255.240.0.0",
  "IP:192.168.0.0/255.255.0.0",
  "DNS:localhost",
];

if (!fs.existsSync(p("ca.pem")) || !fs.existsSync(p("ca-key.pem"))) {
  fs.writeFileSync(
    p("ca.cnf"),
    [
      "[req]", "distinguished_name = dn", "x509_extensions = ca", "prompt = no",
      "[dn]", "CN = Glyph local CA",
      "[ca]",
      "basicConstraints = critical, CA:TRUE, pathlen:0",
      "keyUsage = critical, keyCertSign, cRLSign",
      "subjectKeyIdentifier = hash",
      `nameConstraints = critical, ${PRIVATE_RANGES.map((r) => `permitted;${r}`).join(", ")}`,
    ].join("\n"),
  );
  run(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-sha256", "-days", "365", "-keyout", p("ca-key.pem"), "-out", p("ca.pem"), "-config", p("ca.cnf")]);
  console.log("Made a local certificate authority: .cert/ca.pem (install this on the phone once).");
}

const ips = ["127.0.0.1", ...lanAddresses()];
const san = ["DNS:localhost", ...ips.map((ip) => `IP:${ip}`)].join(",");
fs.writeFileSync(
  p("leaf.ext"),
  [
    "basicConstraints = CA:FALSE",
    "keyUsage = critical, digitalSignature, keyEncipherment",
    "extendedKeyUsage = serverAuth",
    `subjectAltName = ${san}`,
  ].join("\n"),
);
run(["req", "-newkey", "rsa:2048", "-nodes", "-sha256", "-keyout", p("key.pem"), "-out", p("leaf.csr"), "-subj", "/CN=Glyph local server"]);
run(["x509", "-req", "-in", p("leaf.csr"), "-CA", p("ca.pem"), "-CAkey", p("ca-key.pem"), "-CAcreateserial", "-out", p("leaf.pem"), "-days", "30", "-sha256", "-extfile", p("leaf.ext")]);
// Serve the chain: server certificate, then the CA.
fs.writeFileSync(p("cert.pem"), fs.readFileSync(p("leaf.pem"), "utf8") + fs.readFileSync(p("ca.pem"), "utf8"));
for (const f of ["ca.cnf", "ca.srl", "leaf.csr", "leaf.ext", "leaf.pem"]) fs.rmSync(p(f), { force: true });
console.log(`Server certificate written to .cert/ for: ${san} (valid 30 days).`);
console.log("Start the server with: node scripts/serve.mjs --https");
