/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// A test-only QR reader that works on a module matrix (no image processing).
// Written separately from src/qr/encoder.js so the tests check the encoder
// against the standard rather than against itself: alignment positions come
// from the printed table in ISO/IEC 18004 Annex E, masks are written in the
// standard's i (row) / j (column) form, format information is matched by
// Hamming distance against all 32 valid codes, and Reed–Solomon is checked by
// evaluating syndromes, not by redoing the division.

import { blockInfo, totalCodewords, GF_EXP, GF_LOG } from "../../src/qr/encoder.js";

// ISO/IEC 18004:2015 Table E.1, versions 1–40.
const ALIGNMENT_TABLE = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78],
  [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98],
  [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
  [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134],
  [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150],
  [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162],
  [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170],
];
export { ALIGNMENT_TABLE };

/** Mask conditions as printed (i = row, j = column). */
const MASK = [
  (/** @type {number} */ i, /** @type {number} */ j) => (i + j) % 2 === 0,
  (/** @type {number} */ i) => i % 2 === 0,
  (/** @type {number} */ _i, /** @type {number} */ j) => j % 3 === 0,
  (/** @type {number} */ i, /** @type {number} */ j) => (i + j) % 3 === 0,
  (/** @type {number} */ i, /** @type {number} */ j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (/** @type {number} */ i, /** @type {number} */ j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (/** @type {number} */ i, /** @type {number} */ j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (/** @type {number} */ i, /** @type {number} */ j) => (((i * j) % 3) + ((i + j) % 2)) % 2 === 0,
];

/** The 32 valid format words, worked out by polynomial long division. */
function formatCodes() {
  /** @type {{ word: number, ecc: "L" | "M" | "Q" | "H", mask: number }[]} */
  const out = [];
  /** @type {Record<number, "L" | "M" | "Q" | "H">} */
  const lv = { 1: "L", 0: "M", 3: "Q", 2: "H" };
  for (let d = 0; d < 32; d++) {
    let r = d << 10;
    for (let bit = 14; bit >= 10; bit--) if (r & (1 << bit)) r ^= 0b10100110111 << (bit - 10);
    out.push({ word: ((d << 10) | r) ^ 0b101010000010010, ecc: lv[d >> 3], mask: d & 7 });
  }
  return out;
}
const FORMATS = formatCodes();

/** @param {number} a @param {number} b */
const popcount = (a, b) => {
  let x = a ^ b;
  let n = 0;
  while (x) {
    n += x & 1;
    x >>>= 1;
  }
  return n;
};

/**
 * Read a code from its modules.
 * @param {ArrayLike<number>} m size·size, row-major, 1 = dark
 * @param {number} size
 */
export function readMatrix(m, size) {
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 40) throw new Error(`Bad size ${size}`);
  const at = (/** @type {number} */ r, /** @type {number} */ c) => m[r * size + c] & 1;

  // Format information, both copies (most significant bit first in reading order).
  let f1 = 0;
  for (let c = 0; c <= 5; c++) f1 = (f1 << 1) | at(8, c);
  f1 = (f1 << 1) | at(8, 7);
  f1 = (f1 << 1) | at(8, 8);
  f1 = (f1 << 1) | at(7, 8);
  for (let r = 5; r >= 0; r--) f1 = (f1 << 1) | at(r, 8);
  let f2 = 0;
  for (let r = size - 1; r >= size - 7; r--) f2 = (f2 << 1) | at(r, 8);
  for (let c = size - 8; c < size; c++) f2 = (f2 << 1) | at(8, c);
  let best = FORMATS[0];
  let bestDist = 99;
  for (const f of FORMATS) {
    const d = Math.min(popcount(f.word, f1), popcount(f.word, f2));
    if (d < bestDist) {
      bestDist = d;
      best = f;
    }
  }
  if (bestDist > 3) throw new Error("Unreadable format information");
  if (at(size - 8, 8) !== 1) throw new Error("Dark module missing");

  // Version information, checked against the version from the size.
  if (version >= 7) {
    let v1 = 0;
    let v2 = 0;
    for (let i = 17; i >= 0; i--) {
      v1 = (v1 << 1) | at(Math.floor(i / 3), size - 11 + (i % 3)); // top right, read by rows
      v2 = (v2 << 1) | at(size - 11 + (i % 3), Math.floor(i / 3)); // bottom left
    }
    if (v1 >> 12 !== version || v2 >> 12 !== version) throw new Error(`Version information says ${v1 >> 12}/${v2 >> 12}, size says ${version}`);
    let r = version << 12;
    for (let bit = 17; bit >= 12; bit--) if (r & (1 << bit)) r ^= 0b1111100100101 << (bit - 12);
    if (v1 !== ((version << 12) | r)) throw new Error("Bad version BCH code");
  }

  // Which modules hold data.
  const reserved = new Uint8Array(size * size);
  const mark = (/** @type {number} */ r, /** @type {number} */ c) => {
    if (r >= 0 && c >= 0 && r < size && c < size) reserved[r * size + c] = 1;
  };
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) mark(r, c); // top-left finder + format
  for (let r = 0; r < 9; r++) for (let c = size - 8; c < size; c++) mark(r, c);
  for (let r = size - 8; r < size; r++) for (let c = 0; c < 9; c++) mark(r, c);
  for (let k = 0; k < size; k++) {
    mark(6, k);
    mark(k, 6);
  }
  const al = ALIGNMENT_TABLE[version];
  for (const r of al) {
    for (const c of al) {
      if ((r === 6 && c === 6) || (r === 6 && c === al[al.length - 1]) || (r === al[al.length - 1] && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) mark(r + dr, c + dc);
    }
  }
  if (version >= 7) {
    for (let a = 0; a < 6; a++) {
      for (let b = size - 11; b < size - 8; b++) {
        mark(a, b);
        mark(b, a);
      }
    }
  }

  // Read the bits, unmasking as we go: upward and downward two-module columns.
  /** @type {number[]} */
  const bits = [];
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let k = 0; k < size; k++) {
      const r = upward ? size - 1 - k : k;
      for (const c of [col, col - 1]) {
        if (reserved[r * size + c]) continue;
        bits.push(at(r, c) ^ (MASK[best.mask](r, c) ? 1 : 0));
      }
    }
    upward = !upward;
  }
  const total = totalCodewords(version);
  const words = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    words[i] = b;
  }

  // De-interleave and check every block's syndromes are zero.
  const { eccPerBlock, blocks } = blockInfo(version, best.ecc);
  const longBlocks = total % blocks;
  const shortData = Math.floor(total / blocks) - eccPerBlock;
  /** @type {number[][]} */
  const blockWords = Array.from({ length: blocks }, () => []);
  let p = 0;
  for (let i = 0; i <= shortData; i++) {
    for (let b = 0; b < blocks; b++) {
      const isLong = b >= blocks - longBlocks;
      if (i < shortData || isLong) blockWords[b].push(words[p++]);
    }
  }
  for (let i = 0; i < eccPerBlock; i++) for (let b = 0; b < blocks; b++) blockWords[b].push(words[p++]);
  /** @type {number[]} */
  const data = [];
  for (const bw of blockWords) {
    for (let k = 0; k < eccPerBlock; k++) {
      // Evaluate the codeword polynomial at α^k (Horner's rule).
      let s = 0;
      for (const w of bw) s = (s === 0 ? 0 : GF_EXP[(GF_LOG[s] + k) % 255]) ^ w;
      if (s !== 0) throw new Error(`Reed–Solomon check failed (syndrome ${k})`);
    }
    data.push(...bw.slice(0, bw.length - eccPerBlock));
  }

  // Parse segments.
  let pos = 0;
  const take = (/** @type {number} */ n) => {
    let v = 0;
    for (let k = 0; k < n; k++) {
      const byte = data[(pos + k) >> 3] ?? 0;
      v = (v << 1) | ((byte >> (7 - ((pos + k) & 7))) & 1);
    }
    pos += n;
    return v;
  };
  const range = version < 10 ? 0 : version < 27 ? 1 : 2;
  const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  /** @type {number[]} */
  const bytes = [];
  /** @type {string[]} */
  const modes = [];
  const end = data.length * 8;
  while (end - pos >= 4) {
    const mode = take(4);
    if (mode === 0) break;
    if (mode === 1) {
      let n = take([10, 12, 14][range]);
      modes.push("numeric");
      for (; n >= 3; n -= 3) for (const ch of String(take(10)).padStart(3, "0")) bytes.push(ch.charCodeAt(0));
      if (n === 2) for (const ch of String(take(7)).padStart(2, "0")) bytes.push(ch.charCodeAt(0));
      if (n === 1) bytes.push(String(take(4)).charCodeAt(0));
    } else if (mode === 2) {
      let n = take([9, 11, 13][range]);
      modes.push("alphanumeric");
      for (; n >= 2; n -= 2) {
        const v = take(11);
        bytes.push(ALNUM.charCodeAt(Math.floor(v / 45)), ALNUM.charCodeAt(v % 45));
      }
      if (n === 1) bytes.push(ALNUM.charCodeAt(take(6)));
    } else if (mode === 4) {
      const n = take([8, 16, 16][range]);
      modes.push("byte");
      for (let k = 0; k < n; k++) bytes.push(take(8));
    } else if (mode === 7) {
      take(8); // ECI designator (one byte form); treat everything as UTF-8 here
    } else {
      throw new Error(`Unsupported mode ${mode}`);
    }
  }
  if (pos > end) throw new Error("Data ran past the end");
  const text = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
  return { text, version, ecc: best.ecc, mask: best.mask, modes };
}
