// PNG in plain Node: read a browser's screenshot, write it again as an indexed (8-bit palette)
// PNG at the strongest compression, stamped with the hash of the SVG it was drawn from. A share
// card is flat colour and text, so 256 colours hold it: the most frequent ones become the
// palette and every other colour (anti-aliasing) takes the nearest. The encoder writes no time and
// sorts every tie, so the same pixels give the same bytes; the stamp lets the head gate refuse an
// image that was drawn from another SVG than the one beside it.
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** The tEXt keyword of the stamp: the sha256 of the SVG the image was drawn from. */
export const STAMP = 'boxer:source';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** The chunks of a PNG as [{type, data}]; throws on a file that is not one. */
export function chunks(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('png: no signature');
  const out = [];
  for (let at = 8; at + 8 <= buf.length;) {
    const len = buf.readUInt32BE(at);
    out.push({ type: buf.toString('latin1', at + 4, at + 8),
      data: buf.subarray(at + 8, at + 8 + len) });
    at += 12 + len;
  }
  return out;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** Undoes the five row filters of a PNG in place: `raw` is [filter, bytes...] per row. */
function unfilter(raw, height, stride, bpp) {
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const a = i >= bpp ? out[row + i - bpp] : 0;
      const b = y ? out[row - stride + i] : 0;
      const c = y && i >= bpp ? out[row - stride + i - bpp] : 0;
      const x = raw[src + i];
      const v = f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1)
        : f === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw new Error(`png: unknown filter ${f}`);
      out[row + i] = v & 0xff;
    }
  }
  return out;
}

/**
 * Decodes an 8-bit, non-interlaced PNG of colour type 2 (RGB), 6 (RGBA) or 3 (palette) into
 * {width, height, rgb: Buffer of width x height x 3}. Alpha is dropped: a screenshot is opaque.
 */
export function decodePng(buf) {
  const cs = chunks(buf);
  const ihdr = cs.find((c) => c.type === 'IHDR')?.data;
  if (!ihdr) throw new Error('png: no IHDR');
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const [depth, type, , , interlace] = ihdr.subarray(8, 13);
  if (depth !== 8 || interlace !== 0 || ![2, 3, 6].includes(type)) {
    throw new Error(`png: unsupported depth ${depth}, colour type ${type}, interlace ${interlace}`);
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 1;
  const raw = inflateSync(Buffer.concat(cs.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const px = unfilter(raw, height, width * bpp, bpp);
  const plte = cs.find((c) => c.type === 'PLTE')?.data;
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    if (type === 3) plte.copy(rgb, i * 3, px[i] * 3, px[i] * 3 + 3);
    else px.copy(rgb, i * 3, i * bpp, i * bpp + 3);
  }
  return { width, height, rgb };
}

// One count and one palette index per 24-bit colour, allocated once and cleared after each image:
// a card has a million pixels and a few thousand colours, and a Map per pixel is the slow part.
let COUNTS = null;
let INDEX = null;

/** The palette of `rgb`: its 256 most frequent colours (ties by value), and `at(colour)`, the
 *  colour's index in it, the nearest when it is not in it. Call done() when finished with it. */
export function quantise(rgb) {
  COUNTS ??= new Uint32Array(1 << 24);
  INDEX ??= new Uint8Array(1 << 24);
  const keys = [];
  for (let i = 0; i < rgb.length; i += 3) {
    const k = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
    if (COUNTS[k] === 0) keys.push(k);
    COUNTS[k] += 1;
  }
  const palette = [...keys].sort((a, b) => COUNTS[b] - COUNTS[a] || a - b).slice(0, 256);
  const inPalette = new Set(palette);
  palette.forEach((k, i) => {
    INDEX[k] = i;
  });
  for (const k of keys) {
    if (inPalette.has(k)) continue;
    let best = 0;
    let bestD = Infinity;
    palette.forEach((p, i) => {
      const d = ((k >> 16) - (p >> 16)) ** 2 + (((k >> 8) & 255) - ((p >> 8) & 255)) ** 2
        + ((k & 255) - (p & 255)) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    INDEX[k] = best;
  }
  return {
    palette,
    exact: keys.length <= 256,
    at: (k) => INDEX[k],
    done: () => keys.forEach((k) => {
      COUNTS[k] = 0;
    }),
  };
}

/** An indexed PNG of {width, height, rgb}, with `text` as tEXt chunks ({keyword: value}). */
export function encodePng({ width, height, rgb }, text = {}) {
  const q = quantise(rgb);
  const { palette } = q;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 3, 0, 0, 0], 8);
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((k, i) => plte.set([k >> 16, (k >> 8) & 255, k & 255], i * 3));
  // A palette image compresses best unfiltered (filter 0 on every row).
  const raw = Buffer.alloc(height * (width + 1));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      raw[y * (width + 1) + 1 + x] = q.at((rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2]);
    }
  }
  q.done();
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    ...Object.entries(text).sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => chunk('tEXt', Buffer.from(`${k}\0${v}`, 'latin1'))),
    chunk('IDAT', deflateSync(raw, { level: 9, memLevel: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** The tEXt chunks of a PNG as {keyword: value}; {} for a file that is not a PNG. */
export function textOf(buf) {
  let cs;
  try {
    cs = chunks(buf);
  } catch {
    return {};
  }
  return Object.fromEntries(cs.filter((c) => c.type === 'tEXt').map((c) => {
    const s = c.data.toString('latin1');
    const z = s.indexOf('\0');
    return [s.slice(0, z), s.slice(z + 1)];
  }));
}
