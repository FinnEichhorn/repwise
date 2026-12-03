// Draws the Repwise icon and writes the PNG and SVG icons to public/icons.
// The mark is a tick (a rep done) whose long arm becomes an upward arrow
// (getting stronger). No dependencies: a tiny anti-aliased rasteriser plus a
// minimal PNG encoder. Run with `npm run icons`.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// Paper and seal red, matching the app.
const BG = [0xf3, 0xef, 0xe6];
const MARK = [0xb8, 0x32, 0x2a];

// Designed on a 512 grid. Everything sits inside the central 80% circle, so
// the same image is safe as a maskable icon (Android crops it).
const STROKE = 26; // half the line width
const TICK = [
  [138, 272],
  [214, 348],
  [338, 206],
];
const [tx, ty] = [TICK[2][0] - TICK[1][0], TICK[2][1] - TICK[1][1]];
const len = Math.hypot(tx, ty);
const dir = [tx / len, ty / len];
const perp = [-dir[1], dir[0]];
const HEAD_LENGTH = 92;
const HEAD_HALF_WIDTH = 62;
const tip = [TICK[2][0] + dir[0] * HEAD_LENGTH, TICK[2][1] + dir[1] * HEAD_LENGTH];
const HEAD = [
  tip,
  [TICK[2][0] + perp[0] * HEAD_HALF_WIDTH, TICK[2][1] + perp[1] * HEAD_HALF_WIDTH],
  [TICK[2][0] - perp[0] * HEAD_HALF_WIDTH, TICK[2][1] - perp[1] * HEAD_HALF_WIDTH],
];

function nearSegment(px, py, [ax, ay], [bx, by], r) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2 <= r * r;
}

function inTriangle(px, py, [a, b, c]) {
  const side = (p, q) => (q[0] - p[0]) * (py - p[1]) - (q[1] - p[1]) * (px - p[0]);
  const s1 = side(a, b);
  const s2 = side(b, c);
  const s3 = side(c, a);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
}

function inside(px, py) {
  return (
    nearSegment(px, py, TICK[0], TICK[1], STROKE) ||
    nearSegment(px, py, TICK[1], TICK[2], STROKE) ||
    inTriangle(px, py, HEAD)
  );
}

function render(size) {
  const scale = 512 / size;
  const samples = 4;
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) * scale;
          const py = (y + (sy + 0.5) / samples) * scale;
          if (inside(px, py)) hits++;
        }
      }
      const a = hits / samples ** 2;
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(BG[c] * (1 - a) + MARK[c] * a);
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Encodes size×size RGBA pixels as a PNG. opaque drops the alpha channel (the App Store icon must have none). */
function encode(rgba, size, opaque = false) {
  const channels = opaque ? 3 : 4;
  const row = size * channels + 1;
  const raw = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    raw[y * row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      rgba.copy(raw, y * row + 1 + x * channels, from, from + channels);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = opaque ? 2 : 6; // RGB or RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const png = (size, opaque = false) => encode(render(size), size, opaque);

/** The iOS launch screen: paper, with the mark small in the middle. Shown cropped to fill the screen. */
function splash(size, markSize) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) rgba.set([...BG, 255], i * 4);
  const mark = render(markSize);
  const offset = Math.round((size - markSize) / 2);
  for (let y = 0; y < markSize; y++) {
    mark.copy(rgba, ((offset + y) * size + offset) * 4, y * markSize * 4, (y + 1) * markSize * 4);
  }
  return encode(rgba, size, true);
}

const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const pt = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const faviconSvg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
  `<rect width="512" height="512" rx="112" fill="${hex(BG)}"/>` +
  `<path d="M${TICK.map(pt).join('L')}" fill="none" stroke="${hex(MARK)}" stroke-width="${STROKE * 2}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="M${HEAD.map(pt).join('L')}Z" fill="${hex(MARK)}"/>` +
  `</svg>
`;

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192));
writeFileSync('public/icons/icon-512.png', png(512));
writeFileSync('public/icons/apple-touch-icon.png', png(180));
writeFileSync('public/icons/favicon.svg', faviconSvg);
console.log('Wrote public/icons: icon-192.png, icon-512.png, apple-touch-icon.png, favicon.svg');

// The iOS app (Capacitor), once `npx cap add ios` has made the project.
const assets = 'ios/App/App/Assets.xcassets';
if (existsSync(assets)) {
  writeFileSync(`${assets}/AppIcon.appiconset/AppIcon-512@2x.png`, png(1024, true));
  const launch = splash(2732, 420);
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    writeFileSync(`${assets}/Splash.imageset/${name}`, launch);
  }
  console.log(`Wrote ${assets}: app icon and launch screen`);
}
