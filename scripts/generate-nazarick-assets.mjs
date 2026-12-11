// Generate Nazarick binary assets (icons, avatars, provider tiles, sounds)
// from source so the repository itself stays text-only. App icon artwork is
// Salim-sama's approved Nazarick emblem (2026-12-09): the emblem alone, gold
// (#D4AF37) on the app's theme black (#0B0B0E), without OVERLORD/Japanese
// text. The emblem alpha mask extracted from his source image is embedded
// below (deflated, base64) so every icon size renders from the same artwork.
// The same emblem lives in public/logos/app-logo.svg and
// src-tauri/icons/android-foreground.svg; the adaptive-icon background is
// #0B0B0E to match the app theme black exactly.
import { deflateSync, inflateSync } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
// Nazarick emblem alpha mask (340x429), extracted from Salim-sama's source
// image with the OVERLORD/Japanese text cropped out and stray specks removed.
const EMBLEM_W = 340, EMBLEM_H = 429;
const EMBLEM_ALPHA = inflateSync(Buffer.from([
  "eNrtXY9rjt3/v/6ItdZaa2utLa2tNYlEliwiTZZFROSJCBERIkKEHiFEDz2E6CGEEEJ+hNAeYY02QkaILSbW9d19X7/Oj/f7fd7n",
  "uu/P890997s+n8fu65xznfO6zo/37+M4vYrujLCvs2u1kyWUyrtcd49tpaeuezcnix1CjW6Cbjm5FnWGJet0j8iiB9IG16cCfp15",
  "QZ1RWfwAOuKGxN4gd0d11mYR1OieK9A9VpX+n8Q6e7IYypT3w5Wp57fl34Zixbe7FY4zUalyJQujSKNdjd4m/m8FXPxgz6NOvcqb",
  "LJARjXExmgUVP4MWL8liqR74ANXoxRcRxWuzaCbpsEsRZ58QaEkWT8fJbXVdG1BHGor/k4W0zDVRh1S+1lg+e1K5DBKKD2AUP5XF",
  "1EzX7IpfyWLKoJBNvcgp/SCLqcXqH8gq3JzF1ALTClbhV1lMGbQ0KP2CU/ptFlObg38up/TrLKZm6rYr3prFNO28VBZTBh23K549",
  "oxi0KSr+IbufpgfThVHxZ9m1n3ZM/2UUf5zF1EwbouJtjOL3s5ia6XBUvJNR/E4WUzNdsiuexVSln7qipI3CVNcBPMxiqtC58gu4",
  "bJqrPZqst/Aii6lCBxO/TZRVpaWQvD/Pcfa4V4EWPv3mkOZpiOzyn1QKv20Oij8BJu9LtYVvvzmm+RqmfwWPWoCZBzFY7WoLP7KY",
  "KhS6ko0Tfiz2fpoE7bHtZpeA34uKNEBmhM++aRvCU4i/up3FVKZyDZDR4bPz0Y/fkz8UCsUiH95/spjKVK0BMjh8Nkv4dUjih50g",
  "bnuymMpUpwEyHOSzpiX+PgvidjCLqUxzNEDGg5guS/x9P/r7VlTqtNZE2e+N6S7ijBJPn+WJvx+K4lNIN7QmfvN4iauUslSQmhYo",
  "GAtuqY+0Jub/3pi+0gBZCTJa8xJ/3wK3zGatiW2/N6Y/NUDW+U+GSBvqKlkyTZjxgqmq+1Ec/b0wHJRjUKH4Mmddcioq0lUUunMy",
  "IVO1et77uk/waeWlfTlysuSsaAZJ0ncNkM+Jn5d63nmXZO/nrvDP2R7gCVBz9M+yT3lJa+e+Poroum7XfVOo/NihIzLVcU75fOp2",
  "eer9kpjYJT3/bXSc/XoLu5WXJOSvJxP6HqLelKtSf/6EGUBaEk+nh3+eSfzZLR9RqPFkh/qWpdJO3acQBQ5k1AciKYxGnubnZBCT",
  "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",
].join(""), "base64"));
function emblemAlpha(u, v) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const fx = u * (EMBLEM_W - 1), fy = v * (EMBLEM_H - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(EMBLEM_W - 1, x0 + 1), y1 = Math.min(EMBLEM_H - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const top = EMBLEM_ALPHA[y0 * EMBLEM_W + x0] * (1 - tx) + EMBLEM_ALPHA[y0 * EMBLEM_W + x1] * tx;
  const bot = EMBLEM_ALPHA[y1 * EMBLEM_W + x0] * (1 - tx) + EMBLEM_ALPHA[y1 * EMBLEM_W + x1] * tx;
  return (top * (1 - ty) + bot * ty) / 255;
}
const EMBLEM_GOLD = [212, 175, 55], EMBLEM_BG = [11, 11, 14]; // #D4AF37 on #0B0B0E
function emblemPixel(fgOnly) {
  // Foreground (Android adaptive) keeps the emblem inside the safe zone and
  // leaves the background to @color/ic_launcher_background (#0B0B0E).
  const heightFrac = fgOnly ? 0.62 : 0.84;
  const widthFrac = heightFrac * (EMBLEM_W / EMBLEM_H);
  return (x, y) => {
    const u = (x - 0.5) / widthFrac + 0.5, v = (y - 0.5) / heightFrac + 0.5;
    const a = emblemAlpha(u, v);
    if (fgOnly) return [...EMBLEM_GOLD, Math.round(a * 255)];
    return [
      EMBLEM_BG[0] + (EMBLEM_GOLD[0] - EMBLEM_BG[0]) * a,
      EMBLEM_BG[1] + (EMBLEM_GOLD[1] - EMBLEM_BG[1]) * a,
      EMBLEM_BG[2] + (EMBLEM_GOLD[2] - EMBLEM_BG[2]) * a,
      255,
    ];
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
for (const [rel, s] of Object.entries(iconSizes)) save(rel, png(s, s, emblemPixel(false)));
// Gold emblem on transparency for the in-app header and splash screen.
save("public/logos/nazarick-emblem.png", png(EMBLEM_W, EMBLEM_H, (x, y) =>
  [...EMBLEM_GOLD, Math.round(emblemAlpha(x, y) * 255)]));
for (const s of [30, 44, 71, 89, 107, 142, 150, 284, 310])
  save(`src-tauri/icons/Square${s}x${s}Logo.png`, png(s, s, emblemPixel(false)));
const android = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [density, s] of Object.entries(android)) {
  save(`src-tauri/icons/android/mipmap-${density}/ic_launcher.png`, png(s, s, emblemPixel(false)));
  save(`src-tauri/icons/android/mipmap-${density}/ic_launcher_round.png`, png(s, s, emblemPixel(false)));
  save(`src-tauri/icons/android/mipmap-${density}/ic_launcher_foreground.png`, png(s * 2, s * 2, emblemPixel(true)));
}
for (const s of [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024])
  save(`src-tauri/icons/ios/AppIcon-${s}.png`, png(s, s, emblemPixel(false)));
for (const s of [32, 64, 128]) save(`browser-extension/icons/${s}.png`, png(s, s, emblemPixel(false)));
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
  const img = png(256, 256, emblemPixel(false));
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
// Logo header SERAGAM + lockup emas Pandora (11 Des 2026, perintah
// Salim-sama 21:58 WIB): karya raster Pandora tidak bisa dibuat ulang
// prosedural, jadi berkas PNG-nya disimpan sebagai base64 text di
// scripts/assets/ (repo tetap text-only, .gitignore menolak *.png di
// public/logos) dan ditulis kembali ke public/logos/ di tiap build.
for (const name of [
  "header-ruang-seragam",
  "header-dewan-seragam",
  "header-anggota-seragam",
  "header-tugas-seragam",
  "header-progres-seragam",
  "header-arsip-seragam",
  "lockup-lambang-dewan-nazarick-emas-1024px",
  "lockup-lambang-nazarick-emas-1024px",
])
  save(
    `public/logos/${name}.png`,
    Buffer.from(readFileSync(join(root, "scripts", "assets", `${name}.b64`), "utf8").replace(/\s/g, ""), "base64"),
  );
console.log("Nazarick assets generated");
