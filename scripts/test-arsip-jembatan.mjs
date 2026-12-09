// Uji jembatan ARSIP (penugasan Albedo 2026-12-10 02:34 WIB): keputusan
// resmi log 01:41, 01:46, 01:52, 02:25 tampil utuh di ARSIP, tahan
// refresh/reset, tanpa menyerok chat dan tanpa dobel.
// Logika diambil langsung dari src/main.ts agar yang diuji kode aslinya.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");

function extract(startNeedle, endNeedle) {
  const a = src.indexOf(startNeedle);
  const b = src.indexOf(endNeedle, a);
  assert(a >= 0 && b > a, `blok tidak ditemukan: ${startNeedle}`);
  return src.slice(a, b);
}

const officialCode = extract(
  "function nazOfficialLogArchiveEntries()",
  "// Arsip otomatis Titus:"
)
  .replace(/: NazArchiveEntry\[\]/g, "")
  .replace(/const entry = \(id: string, at: string, decision: string, decider: string, follow: string\): NazArchiveEntry =>/g,
    "const entry = (id, at, decision, decider, follow) =>")
  .replace(/function nazArchiveMergedList\(local: NazArchiveEntry\[\]\): NazArchiveEntry\[\]/g,
    "function nazArchiveMergedList(local)")
  .replace(/const norm = \(v: string\) =>/g, "const norm = (v) =>");
const curateCode = extract(
  "function nazCurateArchivePoints(",
  "// Field hanya diambil"
)
  .replace(/function nazCurateArchivePoints\(text: string, _source\?: string, createdAtMs\?: number\): string\[\] \| null/g,
    "function nazCurateArchivePoints(text, _source, createdAtMs)")
  .replace(/const labeled = \(label: string\): string \| undefined =>/g, "const labeled = (label) =>")
  .replace(/const firstSentence = \(v: string\) =>/g, "const firstSentence = (v) =>")
  .replace(/function nazArchiveDecisionPoints\(text: string, source\?: string, createdAtMs\?: number\): string\[\]/g,
    "function nazArchiveDecisionPoints(text, source, createdAtMs)");

const { nazOfficialLogArchiveEntries, nazArchiveMergedList, nazCurateArchivePoints } = new Function(
  "nazFormatArchiveDate",
  `${officialCode}\n${curateCode}\nreturn { nazOfficialLogArchiveEntries, nazArchiveMergedList, nazCurateArchivePoints };`
)((ms) => new Date(ms).toISOString());

const official = nazOfficialLogArchiveEntries();
assert.deepEqual(official.map((e) => e.id), [
  "log-2026-12-10-0141",
  "log-2026-12-10-0146",
  "log-2026-12-10-0152",
  "log-2026-12-10-0225",
]);

// Tiap entri resmi tampil utuh: keputusan, pemutus, kapan, tindak lanjut,
// tanpa "Belum tercatat" dan tanpa potongan terpotong.
for (const e of official) {
  const points = nazCurateArchivePoints(e.text, e.source, e.createdAtMs);
  assert(points, `entri ${e.id} harus lolos kurasi ARSIP`);
  assert.equal(points.length, 4);
  assert(points[0].startsWith("Keputusan: ") && points[0].length > 60, points[0]);
  assert(points[1].startsWith("Diputuskan oleh: ") && !points[1].includes("Belum tercatat"), points[1]);
  assert(points[2].startsWith("Kapan: 10 Desember 2026,"), points[2]);
  assert(points[3].startsWith("Tindak lanjut: ") && !points[3].includes("Belum tercatat"), points[3]);
  assert(!/…|\.\.\./.test(e.text), "entri resmi tidak boleh terpotong");
}
assert(official[0].text.includes("5 dari 5"));
assert(official[1].text.includes("00b76c1a-e7a3-4240-9dd1-14743e3b5c69"));
assert(official[2].text.includes("@Titus"));
assert(official[3].text.includes("BELUM LOLOS") && official[3].text.includes("02:18") && official[3].text.includes("02:21"));

// Tahan reset/refresh: data lokal kosong tetap menampilkan entri resmi,
// urut terbaru dulu, dan memanggil ulang hasilnya sama.
for (let i = 0; i < 2; i++) {
  const merged = nazArchiveMergedList([]);
  assert.deepEqual(merged.map((e) => e.id), [
    "log-2026-12-10-0225",
    "log-2026-12-10-0152",
    "log-2026-12-10-0146",
    "log-2026-12-10-0141",
  ]);
}

// Entri lokal lama tetap tampil; salinan entri resmi tidak dobel.
const lokal = [
  { id: "lama-1", text: "Keputusan: contoh lama yang sah\nDiputuskan oleh: Albedo\nKapan: kemarin\nTindak lanjut: lanjut", createdAtMs: 1 },
  { ...official[0] },
  { id: "salinan", text: official[1].text, createdAtMs: official[1].createdAtMs },
];
const merged = nazArchiveMergedList(lokal);
assert.equal(merged.filter((e) => e.id === "log-2026-12-10-0141").length, 1);
assert.equal(merged.filter((e) => e.text === official[1].text).length, 1);
assert(merged.some((e) => e.id === "lama-1"), "entri lokal lama tidak dihapus");

// Render ARSIP, hitungan papan, dan salin memakai daftar gabungan.
for (const needle of [
  "nazArchiveMergedList(nazArchiveList())",
  "const all = nazArchiveMergedList(nazArchiveList());",
]) {
  assert(src.includes(needle), `tidak ditemukan di main.ts: ${needle}`);
}
console.log("test-arsip-jembatan: semua lolos");
