// Uji menu PROGRES (disetujui Salim-sama 2026-12-10 00:59 WIB).
// Logika diambil langsung dari src/main.ts agar yang diuji kode aslinya.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const a = src.indexOf("const NAZ_PROGRESS_STATUSES");
const b = src.indexOf("function renderMobileNazProgressTab", a);
assert(a >= 0 && b > a, "blok PROGRES tidak ditemukan");
const code = src.slice(a, b)
  .replace(/ as const/g, "")
  .replace(/type NazProgressStatus = [^;]+;/g, "")
  .replace(/: Record<NazProgressStatus, string>/g, "")
  .replace(/type NazProgressSubtask = \{[^}]*\};/g, "")
  .replace(/type NazProgressProject = \{[^}]*\};/g, "")
  .replace(/function nazProgressStatusOf\(it: NazTaskEntry\): NazProgressStatus/g, "function nazProgressStatusOf(it)")
  .replace(/function nazProgressProjects\(tasks: NazTaskEntry\[\]\): NazProgressProject\[\]/g, "function nazProgressProjects(tasks)")
  .replace(/\(s: NazProgressStatus\)/g, "(s)")
  .replace(/const seed: NazProgressProject =/g, "const seed =")
  .replace(/const others = new Map<string, NazProgressProject>\(\);/g, "const others = new Map();");
const { nazProgressProjects, NAZ_PROGRESS_STATUS_LABELS } = new Function(
  "nazTaskStatus", "nazIsRealTaskEntry", "nazTaskAssignees", "nazTaskContentSummary", "nazTaskDecisionSource",
  `${code}; return { nazProgressProjects, NAZ_PROGRESS_STATUS_LABELS };`
)(
  (it) => it.status ?? "belum-mulai",
  (it) => it.real !== false,
  (it) => it.members ?? [],
  (it) => it.summary ?? it.text,
  () => undefined);

// Empat status persis persetujuan.
assert.deepEqual(Object.values(NAZ_PROGRESS_STATUS_LABELS),
  ["Belum mulai", "Sedang dikerjakan", "Menunggu bukti", "Selesai"]);

// Kartu contoh PR ARSIP/TUGAS: koordinator Albedo, lima sub-tugas resmi,
// hanya Demiurge Menunggu bukti (commit 8fc66e8), sisanya belum terbukti.
const seedOnly = nazProgressProjects([]);
assert.equal(seedOnly.length, 1);
assert.equal(seedOnly[0].name, "PR ARSIP/TUGAS");
assert.equal(seedOnly[0].coordinator, "Albedo");
assert.deepEqual(seedOnly[0].subtasks.map((x) => x.member),
  ["Titus Annaeus Secundus", "Demiurge", "Yuri Alpha", "CZ", "Sebas Tian"]);
assert.equal(seedOnly[0].subtasks[1].status, "menunggu-bukti");
assert(seedOnly[0].subtasks[1].evidenceUrl.endsWith("/commit/8fc66e8"));
assert(seedOnly[0].subtasks.filter((x) => x.status === "selesai").length === 0,
  "tidak boleh mengarang sub-tugas selesai");

// Laporan anggota memperbarui kartu contoh; penugasan lain jadi kartu sendiri.
const projects = nazProgressProjects([
  { text: "CZ: periksa teknis kartu PR ARSIP/TUGAS", members: ["CZ"], status: "berjalan",
    createdAtMs: Date.parse("2026-12-10T01:10:00+07:00"), summary: "Periksa teknis kartu" },
  { text: "Yuri Alpha: catat notulen PR Video", members: ["Yuri Alpha"], status: "selesai-terverifikasi",
    createdAtMs: Date.parse("2026-12-10T01:20:00+07:00"), summary: "Catat notulen",
    evidenceUrl: "https://example.com/bukti" },
  { text: "penjelasan contoh bukan tugas", real: false, members: ["Demiurge"], status: "selesai-terverifikasi" },
]);
assert.equal(projects[0].subtasks.find((x) => x.member === "CZ").status, "sedang-dikerjakan");
assert(projects[0].updatedAtMs >= Date.parse("2026-12-10T01:10:00+07:00"));
const video = projects.find((p) => p.name === "PR Video");
assert(video, "kartu PR lain harus terbentuk dari penugasan nyata");
assert.equal(video.subtasks[0].status, "selesai");
assert.equal(video.subtasks[0].evidenceUrl, "https://example.com/bukti");
assert(!projects.some((p) => p.subtasks.some((x) => x.task.includes("penjelasan contoh"))),
  "potongan/penjelasan bukan isi PROGRES");

// Menu sejajar RUANG/ANGGOTA/TUGAS/ARSIP dan hanya untuk mengecek.
for (const needle of ['data-mobile-tab="progress"', ">PROGRES</span>", "PROGRES NAZARICK",
  "renderMobileNazProgressTab()", "sub-tugas selesai", "Update terakhir:",
  "Koordinator:", "Salim-sama cukup mengecek"]) {
  assert(src.includes(needle), `tidak ditemukan di main.ts: ${needle}`);
}
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
for (const needle of [".naz-progress-item", ".naz-progress-bar", ".st-progress-selesai"]) {
  assert(css.includes(needle), `tidak ditemukan di styles.css: ${needle}`);
}
console.log("test-progres: semua lolos");
