/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
import { test } from "node:test";
import assert from "node:assert/strict";
import * as qr from "../../src/qr/encoder.js";
import { readMatrix, ALIGNMENT_TABLE } from "../support/read-matrix.js";

const hex = (/** @type {ArrayLike<number>} */ a) => Array.from(a, (b) => b.toString(16).padStart(2, "0")).join(" ");

test("GF(256): exp/log tables, multiplication and division", () => {
  assert.equal(qr.GF_EXP[0], 1);
  assert.equal(qr.GF_EXP[8], 0x1d); // α^8 = x^4 + x^3 + x^2 + 1
  assert.equal(qr.GF_EXP[255], 1);
  assert.equal(qr.gfMul(0, 7), 0);
  assert.equal(qr.gfMul(2, 0x80), 0x1d);
  for (let a = 1; a < 256; a++) {
    assert.equal(qr.gfMul(a, 1), a);
    assert.equal(qr.gfDiv(qr.gfMul(a, 0x9b), 0x9b), a);
    assert.equal(qr.GF_EXP[qr.GF_LOG[a]], a);
  }
  // Multiplication agrees with carry-less multiply then reduce by 0x11D.
  const slowMul = (/** @type {number} */ a, /** @type {number} */ b) => {
    let p = 0;
    for (let i = 0; i < 8; i++) if (b & (1 << i)) p ^= a << i;
    for (let bit = 14; bit >= 8; bit--) if (p & (1 << bit)) p ^= 0x11d << (bit - 8);
    return p;
  };
  for (const [a, b] of [[0x53, 0xca], [3, 7], [255, 255], [0x80, 0x80], [17, 99]]) assert.equal(qr.gfMul(a, b), slowMul(a, b));
  for (const [a, b, c] of [[3, 7, 200], [17, 99, 254], [128, 64, 1]]) {
    assert.equal(qr.gfMul(a, b), qr.gfMul(b, a));
    assert.equal(qr.gfMul(a, b ^ c), qr.gfMul(a, b) ^ qr.gfMul(a, c));
  }
  assert.throws(() => qr.gfDiv(1, 0));
});

test("Reed–Solomon generator polynomials", () => {
  // g(x) for 7 ECC codewords, as exponents of α: 0, 87, 229, 146, 149, 238, 102, 21 (ISO 18004 Annex A).
  assert.deepEqual(Array.from(qr.rsGenerator(7), (c) => qr.GF_LOG[c]), [0, 87, 229, 146, 149, 238, 102, 21]);
  // Every generator vanishes at its roots α^0 … α^(n−1).
  for (const n of [10, 17, 30]) {
    const g = qr.rsGenerator(n);
    for (let k = 0; k < n; k++) {
      let s = 0;
      for (const c of g) s = qr.gfMul(s, qr.gfPow2(k)) ^ c;
      assert.equal(s, 0, `degree ${n}, root ${k}`);
    }
  }
});

test('ISO 18004 Annex I example: "01234567" at 1-M', () => {
  const segs = qr.optimalSegments("01234567", 1);
  assert.deepEqual(segs, [{ mode: "numeric", text: "01234567" }]);
  const data = qr.dataCodewordsFor(segs, 1, "M");
  assert.equal(hex(data), "10 20 0c 56 61 80 ec 11 ec 11 ec 11 ec 11 ec 11");
  assert.equal(hex(qr.rsRemainder(data, 10)), "a5 24 d4 c1 ed 36 c7 87 2c 55");
  const code = qr.encode("01234567", { ecc: "M" });
  assert.equal(code.version, 1);
  assert.equal(hex(code.codewords), hex([...data, ...qr.rsRemainder(data, 10)]));
});

test("capacity table spot checks (ISO 18004 Table 7)", () => {
  /** @type {[number, import("../../src/qr/encoder.js").Ecc, number, number, number][]} version, level, numeric, alphanumeric, byte */
  const rows = [
    [1, "L", 41, 25, 17],
    [1, "M", 34, 20, 14],
    [1, "Q", 27, 16, 11],
    [1, "H", 17, 10, 7],
    [2, "M", 63, 38, 26],
    [7, "L", 370, 224, 154],
    [10, "M", 513, 311, 213],
    [27, "H", 1501, 910, 625],
    [40, "L", 7089, 4296, 2953],
    [40, "H", 3057, 1852, 1273],
  ];
  for (const [v, e, n, a, b] of rows) {
    assert.deepEqual([qr.charCapacity(v, e, "numeric"), qr.charCapacity(v, e, "alphanumeric"), qr.charCapacity(v, e, "byte")], [n, a, b], `${v}-${e}`);
  }
  assert.equal(qr.totalCodewords(1), 26);
  assert.equal(qr.totalCodewords(40), 3706);
  assert.equal(qr.totalCodewords(7), 196);
});

test("alignment pattern positions match Annex E for every version", () => {
  for (let v = 1; v <= 40; v++) assert.deepEqual(qr.alignmentPositions(v), ALIGNMENT_TABLE[v], `version ${v}`);
});

test("mode selection picks the smallest", () => {
  assert.equal(qr.singleMode("0123456789"), "numeric");
  assert.equal(qr.singleMode("HELLO WORLD $%*+-./:"), "alphanumeric");
  assert.equal(qr.singleMode("hello"), "byte");
  assert.deepEqual(qr.optimalSegments("0123456789", 1), [{ mode: "numeric", text: "0123456789" }]);
  assert.deepEqual(qr.optimalSegments("HELLO", 1), [{ mode: "alphanumeric", text: "HELLO" }]);
  assert.deepEqual(qr.optimalSegments("https://example.com", 1), [{ mode: "byte", text: "https://example.com" }]);
  // A long run of digits inside text is worth its own segment…
  const segs = qr.optimalSegments("Order 123456789012345678 ok", 1);
  assert.deepEqual(segs.map((s) => s.mode), ["byte", "numeric", "byte"]);
  assert.equal(segs.map((s) => s.text).join(""), "Order 123456789012345678 ok");
  // …but a short one isn't.
  assert.deepEqual(qr.optimalSegments("a1b", 1), [{ mode: "byte", text: "a1b" }]);
  // Whatever the split, it's never longer than a single segment.
  for (const t of ["ABC123def", "WIFI:T:WPA;S:Home;P:1234567890;;", "1A2B3C4D5E6F", "Prix: 12,50 €"]) {
    for (const v of [1, 10, 27]) {
      const best = qr.segmentsBitLength(qr.optimalSegments(t, v), v);
      assert.ok(best <= qr.segmentsBitLength([{ mode: qr.singleMode(t), text: t }], v), `${t} at ${v}`);
    }
  }
  // Emoji stay whole.
  assert.equal(qr.optimalSegments("👋 HI 123", 1).map((s) => s.text).join(""), "👋 HI 123");
});

test("version choice: the smallest that fits, and a clear error when nothing does", () => {
  assert.equal(qr.encode("x".repeat(17), { ecc: "L" }).version, 1);
  assert.equal(qr.encode("x".repeat(18), { ecc: "L" }).version, 2);
  assert.equal(qr.encode("x".repeat(2953), { ecc: "L" }).version, 40);
  assert.throws(() => qr.encode("x".repeat(2954), { ecc: "L" }), qr.CapacityError);
  assert.throws(() => qr.encode("x".repeat(1274), { ecc: "H" }), /Too much to fit/);
  assert.equal(qr.encode("hi", { minVersion: 5 }).version, 5);
});

test("format information BCH bits", () => {
  // ISO 18004 Table C.1 (after the 101010000010010 mask).
  assert.equal(qr.formatBits("L", 0), 0b111011111000100);
  assert.equal(qr.formatBits("M", 0), 0b101010000010010);
  assert.equal(qr.formatBits("M", 5), 0b100000011001110);
  assert.equal(qr.formatBits("Q", 0), 0b011010101011111);
  assert.equal(qr.formatBits("H", 0), 0b001011010001001);
  assert.equal(qr.formatBits("H", 7), 0b000100000111011);
  // Any two format words differ in at least 7 bits.
  const all = [];
  for (const e of qr.ECC_LEVELS) for (let m = 0; m < 8; m++) all.push(qr.formatBits(e, m));
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      let x = all[i] ^ all[j];
      let n = 0;
      for (; x; x >>>= 1) n += x & 1;
      assert.ok(n >= 7);
    }
  }
});

test("version information BCH bits", () => {
  // ISO 18004 Table D.1.
  assert.equal(qr.versionBits(7), 0x07c94);
  assert.equal(qr.versionBits(8), 0x085bc);
  assert.equal(qr.versionBits(21), 0x15683);
  assert.equal(qr.versionBits(40), 0x28c69);
});

test("mask penalty rules on small matrices", () => {
  // All dark 5×5: rule 1 = 10 runs of 5 × 3; rule 2 = 16 blocks × 3; rule 4 = 100% dark → 10 steps × 10.
  assert.deepEqual(qr.penalty(new Uint8Array(25).fill(1), 5), { n1: 30, n2: 48, n3: 0, n4: 100, total: 178 });
  // Checkerboard 6×6: nothing.
  const cb = new Uint8Array(36).map((_, i) => ((i % 6) + Math.floor(i / 6)) % 2);
  assert.deepEqual(qr.penalty(cb, 6), { n1: 0, n2: 0, n3: 0, n4: 0, total: 0 });
  // A 1:1:3:1:1 finder-like row: light run after it, and the quiet zone before it.
  const m = new Uint8Array(121);
  [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0].forEach((b, i) => (m[i] = b));
  const p = qr.penalty(m, 11);
  assert.equal(p.n3, 80);
  // 6 of 121 dark ≈ 5%: 45 points from 50% → 9 steps.
  assert.equal(p.n4, 90);
});

test("the encoder picks the mask with the lowest penalty", () => {
  const text = "Glyph mask check";
  const chosen = qr.encode(text, { ecc: "Q" });
  for (let k = 0; k < 8; k++) {
    const forced = qr.encode(text, { ecc: "Q", mask: k });
    assert.ok(qr.penalty(chosen.modules, chosen.size).total <= qr.penalty(forced.modules, forced.size).total, `mask ${k}`);
  }
});

test("round trip through an independent matrix reader: all versions and levels", () => {
  const samples = ["01234567", "HELLO WORLD", "https://example.com/path?q=1", "Grüße aus Köln — 東京 👋", "WIFI:T:WPA;S:My\\;Net;P:pa\\:ss;H:false;;"];
  for (const ecc of qr.ECC_LEVELS) {
    for (const t of samples) {
      const c = qr.encode(t, { ecc });
      const r = readMatrix(c.modules, c.size);
      assert.equal(r.text, t);
      assert.equal(r.ecc, ecc);
      assert.equal(r.mask, c.mask);
    }
    for (let v = 1; v <= 40; v++) {
      const t = `v${v} ${ecc} 1234567890 MIXED segments ✓`;
      const c = qr.encode(t, { ecc, minVersion: v });
      assert.ok(c.version >= v);
      assert.equal(readMatrix(c.modules, c.size).text, t, `version ${c.version}-${ecc}`);
    }
  }
  // Full codes at the limit.
  for (const [ecc, n] of /** @type {[import("../../src/qr/encoder.js").Ecc, number][]} */ ([["L", 2953], ["H", 1273]])) {
    const t = "ab".repeat(n).slice(0, n);
    const c = qr.encode(t, { ecc });
    assert.equal(c.version, 40);
    assert.equal(readMatrix(c.modules, c.size).text, t);
  }
});

test("every forced mask still reads back", () => {
  for (let k = 0; k < 8; k++) {
    const c = qr.encode("Mask test 0123", { ecc: "H", mask: k, minVersion: 7 });
    const r = readMatrix(c.modules, c.size);
    assert.equal(r.mask, k);
    assert.equal(r.text, "Mask test 0123");
  }
});
