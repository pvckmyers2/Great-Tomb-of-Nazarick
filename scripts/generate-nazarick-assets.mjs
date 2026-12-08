// Generate Nazarick binary assets (icons, avatars, provider tiles, sounds)
// from source so the repository itself stays text-only. Original artwork:
// black/gold/purple tomb-gate seal and monograms drawn pixel by pixel.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(width, height, pixel) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x / width, y / height);
      const o = y * (width * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}
const BLACK = [7, 6, 14, 255], GOLD = [216, 178, 64, 255], WHITE = [245, 240, 225, 255],
  PURPLE = [122, 84, 180, 255], CLEAR = [0, 0, 0, 0];
function sealPixel(fgOnly) {
  return (x, y) => {
    const dx = x - 0.5, dy = y - 0.44, d = Math.hypot(dx, dy);
    if (Math.abs(d - 0.273) < 0.014) return GOLD;
    if (Math.abs(d - 0.215) < 0.006) return PURPLE;
    // pediment
    if (y > 0.26 && y < 0.45 && Math.abs(dx) < (y - 0.26) * 0.78 && Math.abs(Math.abs(dx) - (y - 0.26) * 0.78) < 0.012) return WHITE;
    // pillars
    if (y > 0.465 && y < 0.645 && [0.383, 0.461, 0.539, 0.617].some((px) => Math.abs(x - px) < 0.011)) return GOLD;
    if (Math.abs(y - 0.668) < 0.012 && x > 0.336 && x < 0.664) return WHITE;
    if (Math.abs(y - 0.715) < 0.01 && x > 0.305 && x < 0.695) return GOLD;
    // gem
    if (Math.abs(dx) / 0.05 + Math.abs(y - 0.414) / 0.07 < 1) return PURPLE;
    if (fgOnly) return CLEAR;
    const edge = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
    if (edge > 0.465) return GOLD;
    if (edge > 0.44) return [88, 60, 140, 255];
    return BLACK;
  };
}
const GLYPHS = {
  A: ["01110","10001","10001","11111","10001","10001","10001"],
  C: ["01110","10001","10000","10000","10000","10001","01110"],
  D: ["11110","10001","10001","10001","10001","10001","11110"],
  M: ["10001","11011","10101","10101","10001","10001","10001"],
  X: ["10001","01010","00100","00100","00100","01010","10001"],
};
function monogram(letter, bg, fg, ring) {
  return (x, y) => {
    const d = Math.hypot(x - 0.5, y - 0.5);
    if (d > 0.49) return CLEAR;
    if (d > 0.455) return ring;
    const gx = Math.floor((x - 0.3) / 0.08), gy = Math.floor((y - 0.24) / 0.075);
    if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && GLYPHS[letter][gy][gx] === "1") return fg;
    return bg;
  };
}
function tile(letter) {
  return (x, y) => {
    const edge = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5));
    if (edge > 0.47) return GOLD;
    const gx = Math.floor((x - 0.3) / 0.08), gy = Math.floor((y - 0.24) / 0.075);
    if (gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && GLYPHS[letter][gy][gx] === "1") return GOLD;
    return [24, 20, 44, 255];
  };
}
function save(rel, buf) {
  const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, buf);
}
const iconSizes = {
  "src-tauri/icons/32x32.png": 32, "src-tauri/icons/64x64.png": 64,
  "src-tauri/icons/128x128.png": 128, "src-tauri/icons/128x128@2x.png": 256,
  "src-tauri/icons/icon.png": 512, "src-tauri/icons/StoreLogo.png": 50,
};
for (const [rel, s] of Object.entries(iconSizes)) save(rel, png(s, s, sealPixel(false)));
for (const s of [30, 44, 71, 89, 107, 142, 150, 284, 310])
  save(`src-tauri/icons/Square${s}x${s}Logo.png`, png(s, s, sealPixel(false)));
const android = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [density, s] of Object.entries(android)) {
  save(`src-tauri/icons/android/mipmap-${density}/ic_launcher.png`, png(s, s, sealPixel(false)));
  save(`src-tauri/icons/android/mipmap-${density}/ic_launcher_round.png`, png(s, s, sealPixel(false)));
  save(`src-tauri/icons/android/mipmap-${density}/ic_launcher_foreground.png`, png(s * 2, s * 2, sealPixel(true)));
}
for (const s of [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024])
  save(`src-tauri/icons/ios/AppIcon-${s}.png`, png(s, s, sealPixel(false)));
for (const s of [32, 64, 128]) save(`browser-extension/icons/${s}.png`, png(s, s, sealPixel(false)));
save("public/avatars/albedo.png", png(256, 256, monogram("A", WHITE, [58, 42, 96, 255], GOLD)));
save("public/avatars/demiurge.png", png(256, 256, monogram("D", [12, 10, 24, 255], GOLD, PURPLE)));
save("public/logos/muse.png", png(256, 256, tile("M")));
save("public/logos/cue.png", png(256, 256, tile("C")));
save("public/logos/xiaodou.png", png(256, 256, tile("X")));
save("public/logos/dot.png", png(256, 256, tile("D")));
// ICO wrapping a 256px PNG
{
  const img = png(256, 256, sealPixel(false));
  const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 0; entry[1] = 0; entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(img.length, 8); entry.writeUInt32LE(22, 12);
  save("src-tauri/icons/icon.ico", Buffer.concat([head, entry, img]));
}
// notification tones as WAV (sine with fade-out)
function wav(freq) {
  const rate = 22050, n = Math.floor(rate * 0.45), data = Buffer.alloc(44 + n * 2);
  data.write("RIFF", 0); data.writeUInt32LE(36 + n * 2, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate, env = Math.max(0, 1 - t / 0.45);
    data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * freq * t) * 0.35 * env * 32767), 44 + i * 2);
  }
  return data;
}
for (const [name, f] of [["crystal", 1568], ["pop", 880], ["marimba", 659], ["piano", 523]])
  save(`public/sounds/${name}.wav`, wav(f));
console.log("Nazarick assets generated");
