// Uji logika model TUGAS otomatis (dipulihkan Salim-sama 2026-12-09 23:15 WIB).
// Parser diambil langsung dari src/main.ts agar yang diuji kode aslinya.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert(a >= 0 && b > a, `penanda tidak ditemukan: ${from}`);
  return src.slice(a, b);
};
const code = [
  slice("const NAZ_TASK_NAME_ALIASES", "function nazAssignmentLines"),
].join("\n")
  .replace(/: Record<string, string>/g, "")
  .replace(/type NazStrictTask = \{[^}]*\};/g, "")
  .replace(/function nazCanonicalTaskName\(raw: string\): string \| null/g, "function nazCanonicalTaskName(raw)")
  .replace(/function nazStrictTaskLines\(text: string\): NazStrictTask\[\]/g, "function nazStrictTaskLines(text)")
  .replace(/function nazIsTaskCreator\(senderName: string, role\?: string\): boolean/g, "function nazIsTaskCreator(senderName, role)")
  .replace(/const out: NazStrictTask\[\] = \[\];/g, "const out = [];")
  .replace(/\?\? null/g, "?? null");
const { nazStrictTaskLines, nazIsTaskCreator } =
  new Function(`${code}; return { nazStrictTaskLines, nazIsTaskCreator };`)();

// Positif: format tegas persis model.
assert.deepEqual(
  nazStrictTaskLines("TUGAS: @Yuri Alpha — mengecek Gmail dan memperbarui isi laporannya — tenggat besok 09.00 WIB"),
  [{ assignee: "Yuri Alpha", content: "mengecek Gmail dan memperbarui isi laporannya",
     deadline: "besok 09.00 WIB",
     line: "TUGAS: @Yuri Alpha — mengecek Gmail dan memperbarui isi laporannya — tenggat besok 09.00 WIB" }]);
assert.equal(nazStrictTaskLines("TUGAS: @Demiurge — susun strategi — 10 Des 2026")[0].assignee, "Demiurge");
assert.equal(nazStrictTaskLines("TUGAS: @CZ2128 — uji app — tanpa tenggat")[0].assignee, "CZ");

// Negatif persis screenshot 21:38: penjelasan + contoh bukan tugas nyata.
assert.equal(nazStrictTaskLines(
  'Tapi status mereka di arsip dan di log belum dicatat sebagai "aktif bertugas", karena Salim-sama sendiri yang akan menghidupkan mereka. Sebas Tian ditegaskan untuk tidak mengaktifkan Yuri/CZ.').length, 0);
assert.equal(nazStrictTaskLines(
  "Ditugaskan ke siapa, dengan nama dan lantainya, misalnya @Demiurge — Lantai 7.").length, 0);
// Negatif 21:15: usulan desain + laporan diarsipkan.
assert.equal(nazStrictTaskLines(
  "Tampilan TUGAS masih kosong, sebaiknya satu kartu untuk satu tugas, penanggung jawab Demiurge.").length, 0);
assert.equal(nazStrictTaskLines(
  "Log tertulis dari Demiurge sudah diterima dan diarsipkan Titus.").length, 0);
// Penugasan jelas Albedo ditangkap nazAssignmentLines (diuji di bawah).
assert.equal(nazStrictTaskLines("Yuri Alpha ditugaskan untuk mengecek Gmail.").length, 0);
assert.equal(nazStrictTaskLines("@Yuri Alpha, tolong cek Gmail.").length, 0);
// Format tegas tak lengkap / nama tak dikenal ditolak.
assert.equal(nazStrictTaskLines("TUGAS: @Yuri Alpha — mengecek Gmail").length, 0);
assert.equal(nazStrictTaskLines("TUGAS: @Orang Asing — mengecek Gmail — besok").length, 0);

// Baris USULAN bukan format tegas.
assert.equal(nazStrictTaskLines("USULAN: Yuri Alpha mengecek Gmail tiap pagi.").length, 0);

// Hanya Salim-sama/Albedo pembuat tugas.
assert.equal(nazIsTaskCreator("Salim-sama", "user"), true);
assert.equal(nazIsTaskCreator("Albedo", "assistant"), true);
assert.equal(nazIsTaskCreator("Demiurge", "assistant"), false);
assert.equal(nazIsTaskCreator("Yuri Alpha", "assistant"), false);

// UI/model otomatis terpasang; tombol jadikan-tugas dan daftar Usulan hilang.
for (const needle of ["nazMigrateLegacyProposalsToAutoTasks", "isCommander",
  "Tugas tercatat otomatis dari pembagian Commander",
  "header-app-nazarick-emas.svg", "header-app-dewan-nazarick-emas.svg",
  "header-tugas-nazarick-emas.svg", "header-arsip-nazarick-emas.svg",
  'aria-label="Balas"', "ICON_REPLY"]) {
  assert(src.includes(needle), `tidak ditemukan di main.ts: ${needle}`);
}
for (const gone of ["Jadikan tugas", "data-naz-proposal-confirm",
  "nazConfirmProposal", ">Balas</button>", "ARSIP KEPUTUSAN TITUS"]) {
  assert(!src.includes(gone), `masih ada di main.ts: ${gone}`);
}
// ARSIP tetap tanpa Hapus.
assert(!src.includes("data-naz-archive-delete"), "tombol Hapus ARSIP tidak boleh ada");


// ARSIP model Titus/Albedo: poin keputusan, bukan tangkapan chat.
const archiveCode = slice("function nazCurateArchivePoints", "// Field hanya diambil")
  .replace(/function nazCurateArchivePoints\(text: string, _source\?: string, createdAtMs\?: number\): string\[\] \| null/,
    "function nazCurateArchivePoints(text, source, createdAtMs)")
  .replace(/function nazArchiveDecisionPoints\(text: string, source\?: string, createdAtMs\?: number\): string\[\]/,
    "function nazArchiveDecisionPoints(text, source, createdAtMs)")
  .replace(/\(label: string\): string \| undefined/g, "(label)")
  .replace(/\(v: string\)/g, "(v)");
const { nazArchiveDecisionPoints, nazCurateArchivePoints } = new Function(
  "nazFormatArchiveDate",
  `${archiveCode}; return { nazArchiveDecisionPoints, nazCurateArchivePoints };`
)((ms) => new Date(ms).toISOString());
// Contoh lama screenshot 21:38 (Titus, sensus Drive 20.26).
const titus = nazArchiveDecisionPoints(
  "Salim-sama — pembaruan sensus Drive masuk ke arsip: dengan laporan @Aura & Mare (terhubung sejak 20:17 WIB), keenam anggota yang lain menyusul. Seluruh 10 anggota kini berstatus Drive terhubung. Satu klasifikasi yang saya jaga di arsip: enam laporan terakhir tercatat sebagai pernyataan anggota — bukti aktivitas berkas belum ada.",
  "Dewan Nazarick • Titus Annaeus Secundus", Date.UTC(2026, 11, 9, 13, 26));
assert.equal(nazCurateArchivePoints(
  "Salim-sama — pembaruan sensus Drive masuk ke arsip: dengan laporan @Aura & Mare (terhubung sejak 20:17 WIB), keenam anggota yang lain menyusul. Seluruh 10 anggota kini berstatus Drive terhubung. Satu klasifikasi yang saya jaga di arsip: enam laporan terakhir tercatat sebagai pernyataan anggota — bukti aktivitas berkas belum ada.",
  "Dewan Nazarick • Titus Annaeus Secundus", Date.UTC(2026, 11, 9, 13, 26)), null,
  "laporan sensus bukan keputusan nyata, tidak boleh jadi entri ARSIP");
// Keputusan eksplisit dengan pemutus + tindak lanjut tertulis.
const explicit = nazArchiveDecisionPoints(
  "Keputusan resmi: ARSIP hanya-tambah. Disetujui oleh Salim-sama. Tindak lanjut: Demiurge menerapkan model ini.",
  "Dewan Nazarick • Albedo", Date.UTC(2026, 11, 9, 14, 51));
assert.equal(explicit[0], "Keputusan: ARSIP hanya-tambah");
assert.equal(explicit[1], "Diputuskan oleh: Salim-sama");
assert.equal(explicit[3], "Tindak lanjut: Demiurge menerapkan model ini");
assert(src.includes("nazArchiveDecisionPoints(e.text, e.source, e.createdAtMs)"));


// Rangkuman TUGAS mirip ARSIP: poin berlabel, bukan chat mentah panjang.
const summaryCode = slice("function nazTaskContentSummary", "// Model ARSIP Titus/Albedo")
  .replace(/function nazTaskContentSummary\(it: NazTaskEntry\): string/g, "function nazTaskContentSummary(it)")
  .replace(/function nazTaskSummaryPoints\(it: NazTaskEntry\): string\[\]/g, "function nazTaskSummaryPoints(it)")
  .replace(/function nazTaskDeadline\(text: string\): string \| undefined/g, "function nazTaskDeadline(text)")
  .replace(/function nazTaskDecisionSource\(text: string\): string \| undefined/g, "function nazTaskDecisionSource(text)")
  .replace(/function nazIsRealTaskEntry\(it: NazTaskEntry\): boolean/g, "function nazIsRealTaskEntry(it)")
  .replace(/\(line: string\)/g, "(line)")
  .replace(/\(x: string, max: number\)/g, "(x, max)");
const longAssignment = `Yuri Alpha: mengecek Gmail dan memperbarui isi laporannya ${"dengan rincian panjang ".repeat(30)}`;
const { nazTaskSummaryPoints } = new Function(
  "nazStrictTaskLines", "nazAssignmentLines", "nazTaskNamesIn", "NAZ_TASK_VERBS",
  "nazTaskTitle", "nazTaskAssignees", "nazTaskStatus", "NAZ_TASK_STATUS_LABELS",
  `${summaryCode}; return { nazTaskSummaryPoints };`
)(
  () => [], () => [longAssignment], () => ["Yuri Alpha"], "mengecek|memperbarui",
  () => "Judul cadangan", () => ["Yuri Alpha"], () => "belum-mulai",
  { "belum-mulai": "Belum mulai" });
const summary = nazTaskSummaryPoints({ text: longAssignment });
assert.equal(summary.length, 4);
assert(summary[0].startsWith("Tugas: Mengecek Gmail dan memperbarui isi laporannya"));
assert(!summary[0].includes("…"), "isi tugas utuh, tidak terpotong ellipsis");
assert(summary[0].includes("dengan rincian panjang"), "isi tugas tidak boleh dipotong");
assert.equal(summary[1], "Penanggung jawab: Yuri Alpha");
assert.equal(summary[2], "Tenggat: Belum tercatat");
assert.equal(summary[3], "Sumber keputusan: Belum tercatat");
// Teks asli tugas otomatis disimpan utuh untuk audit/pencarian.
assert(src.includes("nazAddTask(text, `${groupName} • ${senderName}`"));
assert(src.includes("nazTaskSummaryPoints(it).map"));
// Kartu TUGAS model ARSIP: meta emas di atas, Salin ikon kanan atas,
// Status badge mencolok terlabel, bukan bullet yang tenggelam.
for (const needle of ["naz-list-item naz-archive-item naz-task-item",
  "naz-task-status-badge", "Status: ${escapeHtml(NAZ_TASK_STATUS_LABELS[status])}",
  "data-naz-task-copy", "[data-naz-task-copy]"]) {
  assert(src.includes(needle), `model kartu TUGAS/ARSIP tidak ditemukan: ${needle}`);
}
assert(!src.includes("naz-task-foot"), "meta bawah kartu TUGAS lama harus hilang");


// Kurasi ARSIP: entri utuh tanpa ellipsis, pemutus/tindak lanjut tertulis diambil.
const longDecision = "Keputusan: " + "model ARSIP dan TUGAS dirapikan menjadi entri utuh hasil kurasi ".repeat(6).trim()
  + ". Diputuskan oleh Salim-sama. Tindak lanjut: Demiurge menerapkan kurasi ini dan melaporkan hasilnya kepada Albedo.";
const curated = nazCurateArchivePoints(longDecision, "Dewan Nazarick • Titus Annaeus Secundus", Date.UTC(2026, 11, 10, 0, 49));
assert(curated && !curated.join(" ").includes("…"), "keputusan panjang tidak boleh terpotong ellipsis");
assert.equal(curated[1], "Diputuskan oleh: Salim-sama");
assert.equal(curated[3], "Tindak lanjut: Demiurge menerapkan kurasi ini dan melaporkan hasilnya kepada Albedo");
// Potongan chat contoh Salim-sama ditolak kurasi.
assert.equal(nazCurateArchivePoints(
  "Keputusan: dua-duanya tercatat rapi sebagai pili…", "Dewan Nazarick • Titus Annaeus Secundus", 1), null);
assert.equal(nazCurateArchivePoints(
  "Laporan Demiurge tercatat terkirim du…", "Dewan Nazarick • Albedo", 1), null);
assert.equal(nazCurateArchivePoints(
  "Penjelasan: misalnya keputusan dibuat seperti contoh ini untuk Demiurge.", "Dewan Nazarick • Albedo", 1), null);
assert.equal(nazCurateArchivePoints(
  "Sebaiknya ARSIP dibuat begini, usulan saya satu kartu satu keputusan.", "Dewan Nazarick • Albedo", 1), null);
// Berlabel utuh seperti log-keputusan.md.
const labeled = nazCurateArchivePoints(
  "Keputusan: Usulan dicabut dan TUGAS sepenuhnya dipegang Albedo.\nDiputuskan oleh: Salim-sama\nKapan: 10 Des 2026, 00.46 WIB\nTindak lanjut: Demiurge merapikan ARSIP dan TUGAS.",
  "Dewan Nazarick • Albedo", Date.UTC(2026, 11, 9, 17, 46));
assert.equal(labeled[0], "Keputusan: Usulan dicabut dan TUGAS sepenuhnya dipegang Albedo");
assert.equal(labeled[1], "Diputuskan oleh: Salim-sama");
assert.equal(labeled[2], "Kapan: 10 Des 2026, 00.46 WIB");
assert.equal(labeled[3], "Tindak lanjut: Demiurge merapikan ARSIP dan TUGAS");
// Render menyaring entri lama potongan chat, data tidak dihapus.
assert(src.includes("all.filter((e) => nazCurateArchivePoints(e.text, e.source, e.createdAtMs))"));
assert(src.includes("nazTaskList().filter(nazIsRealTaskEntry)"));
assert(!slice("function nazTaskContentSummary", "// Field hanya diambil").includes("…`"), "clip ellipsis ARSIP/TUGAS harus hilang");
assert(!src.includes("slice(0, 240)"), "clip ellipsis TUGAS harus hilang");

assert(src.includes("misalnya|sebagai contoh|contohnya|penjelasan"));
assert(!src.includes("nazTaskNamesIn(l).length).slice(0, 6)"), "fallback Commander nama saja harus hilang");
console.log("test-tugas-otomatis: semua lolos");
