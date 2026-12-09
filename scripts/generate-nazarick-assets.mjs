// Generate Nazarick binary assets (icons, avatars, provider tiles, sounds)
// from source so the repository itself stays text-only. App icon artwork is
// Albedo's design seal (Desain Nazarick, "Ikon App"): a thin gold circle with
// a gold star seal at its centre on an obsidian gradient, gold border. Every
// icon size is rendered from that one vector geometry below — never redrawn
// per resolution. The same geometry lives in public/logos/app-logo.svg and
// src-tauri/icons/android-foreground.svg.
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
  const SS = 3; // supersampling for smooth seal strokes
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const c = pixel((x + (sx + 0.5) / SS) / width, (y + (sy + 0.5) / SS) / height);
        r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
      }
      const o = y * (width * 4 + 1) + 1 + x * 4;
      raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0;
      raw[o + 3] = a / (SS * SS);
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
// Albedo's seal, exactly as in Desain Nazarick.html "Ikon App": viewBox
// 0 0 120 120, circle cx=cy=60 r=50 stroke #C9A86A width 2, star path
// stroke #E6C87E width 2.4, on linear-gradient(160deg,#1B1B29,#08080E)
// with a 1px #C9A86A border; the 62px seal sits centred in the 96px icon.
const SEAL_GOLD = [201, 168, 106, 255], SEAL_STAR = [230, 200, 126, 255];
const STAR = [[60,24],[67,45],[89,45],[71,58],[77,80],[60,67],[43,80],[49,58],[31,45],[53,45]]
  .map(([px, py]) => [px / 120, py / 120]);
function segDist(x, y, [ax, ay], [bx, by]) {
  const vx = bx - ax, vy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(x - ax - t * vx, y - ay - t * vy);
}
function sealPixel(fgOnly) {
  // Foreground (Android adaptive) keeps the seal inside the safe zone and
  // leaves the background to @color/ic_launcher_background.
  const scale = fgOnly ? 0.62 : 62 / 96;
  return (x, y) => {
    const px = (x - 0.5) / scale + 0.5, py = (y - 0.5) / scale + 0.5;
    const d = Math.hypot(px - 0.5, py - 0.5);
    if (Math.abs(d - 50 / 120) < 1 / 120) return SEAL_GOLD;
    for (let i = 0; i < STAR.length; i++)
      if (segDist(px, py, STAR[i], STAR[(i + 1) % STAR.length]) < 1.2 / 120) return SEAL_STAR;
    if (fgOnly) return CLEAR;
    // 1px gold border on the rounded square (radius 24/96)
    const qx = Math.abs(x - 0.5) - (0.5 - 0.25), qy = Math.abs(y - 0.5) - (0.5 - 0.25);
    const sdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.25;
    if (sdf > 0) return CLEAR;
    if (sdf > -1 / 96) return SEAL_GOLD;
    const t = Math.max(0, Math.min(1, 0.5 + (x - 0.5) * 0.342 + (y - 0.5) * 0.94));
    return [27 + (8 - 27) * t, 27 + (8 - 27) * t, 41 + (14 - 41) * t, 255];
  };
}
const GLYPHS = {
  A: ["01110","10001","10001","11111","10001","10001","10001"],
  C: ["01110","10001","10000","10000","10000","10001","01110"],
  D: ["11110","10001","10001","10001","10001","10001","11110"],
  M: ["10001","11011","10101","10101","10001","10001","10001"],
  X: ["10001","01010","00100","00100","00100","01010","10001"],
  P: ["11110","10001","10001","11110","10000","10000","10000"],
  S: ["01111","10000","10000","01110","00001","00001","11110"],
  T: ["11111","00100","00100","00100","00100","00100","00100"],
  Y: ["10001","10001","01010","00100","00100","00100","00100"],
  Z: ["11111","00001","00010","00100","01000","10000","11111"],
  L: ["10000","10000","10000","10000","10000","10000","11111"],
  N: ["10001","11001","10101","10011","10001","10001","10001"],
  E: ["11111","10000","10000","11110","10000","10000","11111"],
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
// Avatar monogram seluruh anggota Dewan (palet hitam-emas-gading-ungu tua)
save("public/avatars/pandora.png", png(256, 256, monogram("P", [42, 26, 58, 255], GOLD, GOLD)));
save("public/avatars/sebas.png", png(256, 256, monogram("S", [11, 11, 14, 255], WHITE, GOLD)));
save("public/avatars/titus.png", png(256, 256, monogram("T", [245, 241, 230, 255], [42, 26, 58, 255], GOLD)));
save("public/avatars/aura-mare.png", png(256, 256, monogram("A", [42, 26, 58, 255], WHITE, GOLD)));
save("public/avatars/aura.png", png(256, 256, monogram("A", [58, 42, 96, 255], WHITE, GOLD)));
save("public/avatars/mare.png", png(256, 256, monogram("M", [24, 20, 44, 255], [184, 156, 255, 255], GOLD)));
save("public/avatars/cocytus.png", png(256, 256, monogram("C", [11, 11, 14, 255], GOLD, PURPLE)));
save("public/avatars/shalltear.png", png(256, 256, monogram("S", [42, 26, 58, 255], WHITE, GOLD)));
save("public/avatars/yuri.png", png(256, 256, monogram("Y", [245, 241, 230, 255], [11, 11, 14, 255], PURPLE)));
save("public/avatars/cz.png", png(256, 256, monogram("Z", [24, 20, 44, 255], GOLD, GOLD)));
save("public/avatars/lupusregina.png", png(256, 256, monogram("L", [58, 36, 64, 255], WHITE, GOLD)));
save("public/avatars/narberal.png", png(256, 256, monogram("N", [245, 241, 230, 255], [42, 26, 58, 255], PURPLE)));
save("public/avatars/solution.png", png(256, 256, monogram("S", [32, 24, 56, 255], GOLD, GOLD)));
save("public/avatars/entoma.png", png(256, 256, monogram("E", [46, 30, 74, 255], [245, 233, 200, 255], GOLD)));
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
