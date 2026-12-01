/* Glyph · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// QR Code encoder, written from ISO/IEC 18004:2015. Pure module: no DOM, so
// it runs in the browser and in Node (tests) alike.
//
//   encode("hello", { ecc: "M" }) -> { version, ecc, mask, size, modules, segments }
//
// modules is a size×size Uint8Array in row-major order, 1 = dark.

/** @typedef {"L" | "M" | "Q" | "H"} Ecc */
/** @typedef {"numeric" | "alphanumeric" | "byte"} Mode */
/**
 * @typedef {object} QrCode
 * @property {number} version 1–40
 * @property {Ecc} ecc
 * @property {number} mask 0–7
 * @property {number} size modules per side (17 + 4·version)
 * @property {Uint8Array} modules size·size, row-major, 1 = dark
 * @property {{ mode: Mode, text: string }[]} segments
 * @property {Uint8Array} codewords final interleaved codewords (data + ECC)
 */

export const MIN_VERSION = 1;
export const MAX_VERSION = 40;
/** @type {Ecc[]} */
export const ECC_LEVELS = ["L", "M", "Q", "H"];

// ─── GF(256) ────────────────────────────────────────────────────────────────
// Field with the primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D), α = 2.

export const GF_EXP = new Uint8Array(512);
export const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

/** @param {number} a @param {number} b */
export function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/** @param {number} a @param {number} b */
export function gfDiv(a, b) {
  if (b === 0) throw new RangeError("division by zero in GF(256)");
  if (a === 0) return 0;
  return GF_EXP[(GF_LOG[a] + 255 - GF_LOG[b]) % 255];
}

/** α^n. @param {number} n */
export function gfPow2(n) {
  return GF_EXP[((n % 255) + 255) % 255];
}

// ─── Reed–Solomon ───────────────────────────────────────────────────────────

/** @type {Map<number, Uint8Array>} */
const generatorCache = new Map();

/**
 * Generator polynomial g(x) = (x − α^0)(x − α^1)…(x − α^(degree−1)),
 * coefficients from the highest power down, leading 1 included.
 * @param {number} degree
 */
export function rsGenerator(degree) {
  let g = generatorCache.get(degree);
  if (g) return g;
  g = new Uint8Array(degree + 1);
  g[0] = 1;
  for (let i = 0; i < degree; i++) {
    // Multiply by (x + α^i); in GF(2^8) minus is plus.
    const root = GF_EXP[i];
    for (let j = i + 1; j > 0; j--) g[j] = g[j] ^ gfMul(g[j - 1], root);
  }
  generatorCache.set(degree, g);
  return g;
}

/**
 * The error correction codewords: remainder of data(x)·x^degree divided by g(x).
 * @param {ArrayLike<number>} data @param {number} degree
 */
export function rsRemainder(data, degree) {
  const g = rsGenerator(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    if (factor) for (let j = 0; j < degree; j++) rem[j] ^= gfMul(g[j + 1], factor);
  }
  return rem;
}

// ─── Tables (ISO/IEC 18004 Table 9) ────────────────────────────────────────
// Index 0 is unused so the version is the index. Rows are L, M, Q, H.

const ECC_PER_BLOCK = [
  [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
];
const NUM_BLOCKS = [
  [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
];

/** @param {Ecc} ecc */
function eccIndex(ecc) {
  const i = ECC_LEVELS.indexOf(ecc);
  if (i < 0) throw new RangeError(`Unknown error correction level: ${ecc}`);
  return i;
}

/** @param {number} version */
function checkVersion(version) {
  if (!Number.isInteger(version) || version < MIN_VERSION || version > MAX_VERSION) {
    throw new RangeError(`Version must be 1–40, not ${version}`);
  }
}

/** Modules per side. @param {number} version */
export const sizeOf = (version) => 17 + 4 * version;

/**
 * Centre coordinates of the alignment patterns along one axis (Annex E).
 * @param {number} version
 */
export function alignmentPositions(version) {
  checkVersion(version);
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = sizeOf(version);
  const step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2;
  const out = [6];
  for (let pos = size - 7; out.length < count; pos -= step) out.splice(1, 0, pos);
  return out;
}

/**
 * Modules available for data and ECC (everything but function patterns and
 * format/version information), including remainder bits.
 * @param {number} version
 */
export function rawDataModules(version) {
  checkVersion(version);
  let n = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const a = Math.floor(version / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (version >= 7) n -= 36;
  }
  return n;
}

/** Total codewords (data + ECC). @param {number} version */
export const totalCodewords = (version) => Math.floor(rawDataModules(version) / 8);

/** @param {number} version @param {Ecc} ecc */
export function blockInfo(version, ecc) {
  checkVersion(version);
  const e = eccIndex(ecc);
  return { eccPerBlock: ECC_PER_BLOCK[e][version], blocks: NUM_BLOCKS[e][version] };
}

/** Data codewords for this version and level. @param {number} version @param {Ecc} ecc */
export function dataCodewords(version, ecc) {
  const { eccPerBlock, blocks } = blockInfo(version, ecc);
  return totalCodewords(version) - eccPerBlock * blocks;
}

// ─── Modes and segments ────────────────────────────────────────────────────

export const ALPHANUMERIC = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
/** @type {Record<Mode, number>} */
const MODE_INDICATOR = { numeric: 0b0001, alphanumeric: 0b0010, byte: 0b0100 };

/**
 * Character count indicator length (Table 3).
 * @param {Mode} mode @param {number} version
 */
export function countBits(mode, version) {
  const r = version <= 9 ? 0 : version <= 26 ? 1 : 2;
  return { numeric: [10, 12, 14], alphanumeric: [9, 11, 13], byte: [8, 16, 16] }[mode][r];
}

/** @param {string} ch one code point */
const isNumeric = (ch) => ch >= "0" && ch <= "9";
/** @param {string} ch one code point */
const isAlphanumeric = (ch) => ch.length === 1 && ALPHANUMERIC.includes(ch);

const utf8 = new TextEncoder();

/**
 * Data bits (without header) for a run of text in a mode.
 * @param {Mode} mode @param {string} text
 * @returns {{ bits: number[], count: number }}
 */
export function segmentData(mode, text) {
  /** @type {number[]} */
  const bits = [];
  const put = (/** @type {number} */ value, /** @type {number} */ len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  if (mode === "numeric") {
    if (!/^[0-9]*$/.test(text)) throw new RangeError("Numeric mode takes digits only");
    for (let i = 0; i < text.length; i += 3) {
      const group = text.slice(i, i + 3);
      put(Number(group), group.length * 3 + 1); // 10, 7 or 4 bits
    }
    return { bits, count: text.length };
  }
  if (mode === "alphanumeric") {
    for (let i = 0; i < text.length; i += 2) {
      const a = ALPHANUMERIC.indexOf(text[i]);
      if (a < 0) throw new RangeError(`Not an alphanumeric character: ${text[i]}`);
      if (i + 1 < text.length) {
        const b = ALPHANUMERIC.indexOf(text[i + 1]);
        if (b < 0) throw new RangeError(`Not an alphanumeric character: ${text[i + 1]}`);
        put(a * 45 + b, 11);
      } else {
        put(a, 6);
      }
    }
    return { bits, count: text.length };
  }
  const bytes = utf8.encode(text);
  for (const b of bytes) put(b, 8);
  return { bits, count: bytes.length };
}

/**
 * Bits a list of segments takes at a version (headers included), or
 * Infinity if a count doesn't fit its field.
 * @param {{ mode: Mode, text: string }[]} segs @param {number} version
 */
export function segmentsBitLength(segs, version) {
  let n = 0;
  for (const s of segs) {
    const { bits, count } = segmentData(s.mode, s.text);
    const cb = countBits(s.mode, version);
    if (count >= 1 << cb) return Infinity;
    n += 4 + cb + bits.length;
  }
  return n;
}

/** @type {Mode[]} */
const MODES = ["byte", "alphanumeric", "numeric"];

/**
 * Split text into the mode segments that take the fewest bits at this
 * version, by dynamic programming over characters (costs in 1/6 bit so
 * numeric's 10/3 and alphanumeric's 11/2 bits per character stay integers).
 * @param {string} text @param {number} version
 * @returns {{ mode: Mode, text: string }[]}
 */
export function optimalSegments(text, version) {
  const chars = Array.from(text); // code points, so emoji stay whole
  if (chars.length === 0) return [];
  const head = MODES.map((m) => (4 + countBits(m, version)) * 6);
  let prev = head.slice();
  /** @type {(number)[][]} for each char, for each ending mode: the mode that char used (-1 = impossible) */
  const from = [];
  for (const ch of chars) {
    const cur = [Infinity, Infinity, Infinity];
    const used = [-1, -1, -1];
    cur[0] = prev[0] + utf8.encode(ch).length * 8 * 6;
    used[0] = 0;
    if (isAlphanumeric(ch)) {
      cur[1] = prev[1] + 33;
      used[1] = 1;
    }
    if (isNumeric(ch)) {
      cur[2] = prev[2] + 20;
      used[2] = 2;
    }
    // Switching after this character: start a new segment in mode j.
    const base = cur.slice();
    const baseUsed = used.slice();
    for (let j = 0; j < 3; j++) {
      for (let k = 0; k < 3; k++) {
        if (baseUsed[k] < 0 || k === j) continue;
        const c = Math.ceil(base[k] / 6) * 6 + head[j];
        if (c < cur[j]) {
          cur[j] = c;
          used[j] = k;
        }
      }
    }
    from.push(used);
    prev = cur;
  }
  let mode = prev.indexOf(Math.min(...prev));
  const modes = new Array(chars.length);
  for (let i = chars.length - 1; i >= 0; i--) {
    mode = from[i][mode];
    modes[i] = mode;
  }
  /** @type {{ mode: Mode, text: string }[]} */
  const segs = [];
  for (let i = 0; i < chars.length; i++) {
    const m = MODES[modes[i]];
    const last = segs[segs.length - 1];
    if (last && last.mode === m) last.text += chars[i];
    else segs.push({ mode: m, text: chars[i] });
  }
  return segs;
}

/**
 * The single mode that covers all of the text most compactly.
 * @param {string} text @returns {Mode}
 */
export function singleMode(text) {
  if (/^[0-9]*$/.test(text)) return "numeric";
  if (Array.from(text).every(isAlphanumeric)) return "alphanumeric";
  return "byte";
}

/**
 * How many characters of a mode fit in one segment at this version and level.
 * @param {number} version @param {Ecc} ecc @param {Mode} mode
 */
export function charCapacity(version, ecc, mode) {
  const bits = dataCodewords(version, ecc) * 8 - 4 - countBits(mode, version);
  const maxCount = (1 << countBits(mode, version)) - 1;
  let n;
  if (mode === "numeric") n = Math.floor(bits / 10) * 3 + (bits % 10 >= 7 ? 2 : bits % 10 >= 4 ? 1 : 0);
  else if (mode === "alphanumeric") n = Math.floor(bits / 11) * 2 + (bits % 11 >= 6 ? 1 : 0);
  else n = Math.floor(bits / 8);
  return Math.max(0, Math.min(n, maxCount));
}

// ─── Codewords ─────────────────────────────────────────────────────────────

/**
 * Data codewords for segments at a version and level: headers, data,
 * terminator, padding to a byte, then 0xEC 0x11 pad codewords.
 * @param {{ mode: Mode, text: string }[]} segs @param {number} version @param {Ecc} ecc
 */
export function dataCodewordsFor(segs, version, ecc) {
  const capacity = dataCodewords(version, ecc) * 8;
  /** @type {number[]} */
  const bits = [];
  const put = (/** @type {number} */ value, /** @type {number} */ len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  for (const s of segs) {
    const d = segmentData(s.mode, s.text);
    put(MODE_INDICATOR[s.mode], 4);
    put(d.count, countBits(s.mode, version));
    for (const b of d.bits) bits.push(b);
  }
  if (bits.length > capacity) throw new RangeError("Data doesn't fit this version");
  put(0, Math.min(4, capacity - bits.length)); // terminator
  put(0, (8 - (bits.length % 8)) % 8);
  const out = new Uint8Array(capacity / 8);
  let i = 0;
  for (; i < bits.length / 8; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    out[i] = b;
  }
  for (let pad = 0xec; i < out.length; i++, pad ^= 0xec ^ 0x11) out[i] = pad;
  return out;
}

/**
 * Split data into blocks, add ECC to each, and interleave (§7.6).
 * @param {Uint8Array} data @param {number} version @param {Ecc} ecc
 */
export function addEccAndInterleave(data, version, ecc) {
  const { eccPerBlock, blocks } = blockInfo(version, ecc);
  const total = totalCodewords(version);
  if (data.length !== total - eccPerBlock * blocks) throw new RangeError("Wrong number of data codewords");
  const shortBlocks = blocks - (total % blocks);
  const shortLen = Math.floor(total / blocks); // data + ECC in a short block
  /** @type {{ data: Uint8Array, ecc: Uint8Array }[]} */
  const parts = [];
  for (let i = 0, k = 0; i < blocks; i++) {
    const len = shortLen - eccPerBlock + (i < shortBlocks ? 0 : 1);
    const d = data.subarray(k, k + len);
    k += len;
    parts.push({ data: d, ecc: rsRemainder(d, eccPerBlock) });
  }
  const out = new Uint8Array(total);
  let n = 0;
  const longest = shortLen - eccPerBlock + 1;
  for (let i = 0; i < longest; i++) for (const p of parts) if (i < p.data.length) out[n++] = p.data[i];
  for (let i = 0; i < eccPerBlock; i++) for (const p of parts) out[n++] = p.ecc[i];
  return out;
}

// ─── Format and version information (BCH codes) ───────────────────────────

/** @type {Record<Ecc, number>} */
const ECC_FORMAT_BITS = { L: 0b01, M: 0b00, Q: 0b11, H: 0b10 };

/**
 * 15-bit format information: 2 ECC bits, 3 mask bits, BCH(15,5) with
 * generator 0x537, XOR 0x5412 (§7.9).
 * @param {Ecc} ecc @param {number} mask
 */
export function formatBits(ecc, mask) {
  const data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | (rem & 0x3ff)) ^ 0x5412;
}

/**
 * 18-bit version information for versions 7+: 6 version bits and BCH(18,6)
 * with generator 0x1F25 (§7.10).
 * @param {number} version
 */
export function versionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | (rem & 0xfff);
}

// ─── Matrix ────────────────────────────────────────────────────────────────

/** Mask conditions (Table 10), x = column, y = row. @type {((x: number, y: number) => boolean)[]} */
export const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Matrix {
  /** @param {number} version */
  constructor(version) {
    this.version = version;
    this.size = sizeOf(version);
    this.dark = new Uint8Array(this.size * this.size);
    this.fixed = new Uint8Array(this.size * this.size); // function patterns and format/version areas
    /** @type {Ecc} */
    this.ecc = "L";
  }
  /** @param {number} x @param {number} y @param {boolean | number} dark */
  setFixed(x, y, dark) {
    const i = y * this.size + x;
    this.dark[i] = dark ? 1 : 0;
    this.fixed[i] = 1;
  }
  drawFunctionPatterns() {
    const s = this.size;
    for (let i = 0; i < s; i++) {
      this.setFixed(6, i, i % 2 === 0);
      this.setFixed(i, 6, i % 2 === 0);
    }
    // Finders with their light separators.
    for (const [cx, cy] of [[3, 3], [s - 4, 3], [3, s - 4]]) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= s || y >= s) continue;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          this.setFixed(x, y, d !== 2 && d !== 4);
        }
      }
    }
    const pos = alignmentPositions(this.version);
    const last = pos.length - 1;
    for (let i = 0; i <= last; i++) {
      for (let j = 0; j <= last; j++) {
        // Skip the three corners that overlap the finders.
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            this.setFixed(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }
    this.drawFormat(0); // reserve the areas; redrawn with the real mask
    this.drawVersion();
  }
  /** @param {number} bits 15-bit format information */
  drawFormatBits(bits) {
    const s = this.size;
    const bit = (/** @type {number} */ i) => (bits >>> i) & 1;
    // Around the top-left finder.
    for (let i = 0; i <= 5; i++) this.setFixed(8, i, bit(i));
    this.setFixed(8, 7, bit(6));
    this.setFixed(8, 8, bit(7));
    this.setFixed(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.setFixed(14 - i, 8, bit(i));
    // The second copy, split between the other two finders.
    for (let i = 0; i < 8; i++) this.setFixed(s - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) this.setFixed(8, s - 15 + i, bit(i));
    this.setFixed(8, s - 8, 1); // the dark module
  }
  /** @param {number} mask */
  drawFormat(mask) {
    this.drawFormatBits(formatBits(this.ecc, mask));
  }
  drawVersion() {
    if (this.version < 7) return;
    const bits = versionBits(this.version);
    for (let i = 0; i < 18; i++) {
      const d = (bits >>> i) & 1;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.setFixed(a, b, d);
      this.setFixed(b, a, d);
    }
  }
  /** Place codewords in the two-column zigzag (§7.7.3). @param {Uint8Array} codewords */
  drawCodewords(codewords) {
    const s = this.size;
    let i = 0;
    const total = codewords.length * 8;
    for (let right = s - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // skip the vertical timing pattern
      const upward = ((right + 1) & 2) === 0;
      for (let v = 0; v < s; v++) {
        const y = upward ? s - 1 - v : v;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const k = y * s + x;
          if (this.fixed[k]) continue;
          // Remainder bits past the last codeword stay light.
          this.dark[k] = i < total ? (codewords[i >>> 3] >>> (7 - (i & 7))) & 1 : 0;
          i++;
        }
      }
    }
  }
  /** XOR the data area with a mask (applying twice undoes it). @param {number} mask */
  applyMask(mask) {
    const s = this.size;
    const f = MASKS[mask];
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const k = y * s + x;
        if (!this.fixed[k] && f(x, y)) this.dark[k] ^= 1;
      }
    }
  }
}

// ─── Mask penalty (§7.8.3) ─────────────────────────────────────────────────

/**
 * Penalty score of a finished symbol, per rule and in total. Out-of-bounds
 * counts as light (the quiet zone) for the finder-like pattern rule.
 * @param {Uint8Array} m size·size, 1 = dark @param {number} size
 */
export function penalty(m, size) {
  let n1 = 0;
  let n2 = 0;
  let n3 = 0;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => m[y * size + x];
  // Rule 1: runs of 5+ same-colored modules in a row or column: 3 + (run − 5).
  // Rule 3: 1:1:3:1:1 finder-like pattern with 4 light modules on a side: 40.
  const P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let dir = 0; dir < 2; dir++) {
    for (let a = 0; a < size; a++) {
      const line = new Array(size);
      for (let b = 0; b < size; b++) line[b] = dir === 0 ? at(b, a) : at(a, b);
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && line[b] === line[b - 1]) run++;
        else {
          if (run >= 5) n1 += 3 + run - 5;
          run = 1;
        }
      }
      const padded = [0, 0, 0, 0, ...line, 0, 0, 0, 0];
      for (let b = 0; b + 11 <= padded.length; b++) {
        let ok1 = true;
        let ok2 = true;
        for (let k = 0; k < 11; k++) {
          if (padded[b + k] !== P1[k]) ok1 = false;
          if (padded[b + k] !== P2[k]) ok2 = false;
        }
        if (ok1) n3 += 40;
        if (ok2) n3 += 40;
      }
    }
  }
  // Rule 2: each 2×2 block of one color: 3.
  for (let y = 0; y + 1 < size; y++) {
    for (let x = 0; x + 1 < size; x++) {
      const c = at(x, y);
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) n2 += 3;
    }
  }
  // Rule 4: 10 for every full 5% the dark share is away from 50%.
  let dark = 0;
  for (let i = 0; i < m.length; i++) dark += m[i];
  const n4 = Math.floor(Math.abs((dark * 100) / m.length - 50) / 5) * 10;
  return { n1, n2, n3, n4, total: n1 + n2 + n3 + n4 };
}

// ─── Encode ────────────────────────────────────────────────────────────────

/**
 * Smallest version (within the range) that fits the text at this level,
 * with its segments; null if nothing fits.
 * @param {string} text @param {Ecc} ecc @param {number} [minVersion] @param {number} [maxVersion]
 */
export function chooseVersion(text, ecc, minVersion = MIN_VERSION, maxVersion = MAX_VERSION) {
  /** @type {Map<number, { mode: Mode, text: string }[]>} */
  const byRange = new Map(); // segments only change with the count-field sizes
  for (let v = minVersion; v <= maxVersion; v++) {
    const range = v <= 9 ? 0 : v <= 26 ? 1 : 2;
    let segs = byRange.get(range);
    if (!segs) byRange.set(range, (segs = optimalSegments(text, v)));
    if (segmentsBitLength(segs, v) <= dataCodewords(v, ecc) * 8) return { version: v, segments: segs };
  }
  return null;
}

export class CapacityError extends RangeError {
  /** @param {string} message @param {number} bytes */
  constructor(message, bytes) {
    super(message);
    this.name = "CapacityError";
    this.bytes = bytes;
  }
}

/**
 * Encode text as a QR Code.
 * @param {string} text
 * @param {{ ecc?: Ecc, minVersion?: number, maxVersion?: number, mask?: number }} [opts]
 *   mask: force a mask 0–7; by default the one with the lowest penalty.
 * @returns {QrCode}
 */
export function encode(text, opts = {}) {
  const ecc = opts.ecc ?? "M";
  eccIndex(ecc);
  const minV = opts.minVersion ?? MIN_VERSION;
  const maxV = opts.maxVersion ?? MAX_VERSION;
  checkVersion(minV);
  checkVersion(maxV);
  const pick = chooseVersion(text, ecc, minV, maxV);
  if (!pick) {
    const bytes = utf8.encode(text).length;
    throw new CapacityError(
      `Too much to fit: ${bytes} bytes. The most a code holds at level ${ecc} is about ${charCapacity(MAX_VERSION, ecc, "byte")} bytes of text.`,
      bytes,
    );
  }
  const { version, segments } = pick;
  const codewords = addEccAndInterleave(dataCodewordsFor(segments, version, ecc), version, ecc);
  const mx = new Matrix(version);
  mx.ecc = ecc;
  mx.drawFunctionPatterns();
  mx.drawCodewords(codewords);
  let mask = opts.mask ?? -1;
  if (mask < 0) {
    let best = Infinity;
    for (let k = 0; k < 8; k++) {
      mx.applyMask(k);
      mx.drawFormat(k);
      const p = penalty(mx.dark, mx.size).total;
      if (p < best) {
        best = p;
        mask = k;
      }
      mx.applyMask(k);
    }
  } else if (!Number.isInteger(mask) || mask > 7) {
    throw new RangeError("Mask must be 0–7");
  }
  mx.applyMask(mask);
  mx.drawFormat(mask);
  return { version, ecc, mask, size: mx.size, modules: mx.dark, segments: segments.map((s) => ({ ...s })), codewords };
}

/**
 * Function-pattern map for a version (1 = fixed module), for decoders and tests.
 * @param {number} version
 */
export function functionMap(version) {
  const mx = new Matrix(version);
  mx.drawFunctionPatterns();
  return mx.fixed;
}
