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
  .replace(/function nazTaskStatusUpdatedAtMs\(it: NazTaskEntry\): number/g, "function nazTaskStatusUpdatedAtMs(it)")
  .replace(/function nazProgressPercent\(done: number, total: number\): number/g, "function nazProgressPercent(done, total)")
  .replace(/function nazProgressProjects\(tasks: NazTaskEntry\[\]\): NazProgressProject\[\]/g, "function nazProgressProjects(tasks)")
  .replace(/\(s: NazProgressStatus\)/g, "(s)")
  .replace(/const seed: NazProgressProject =/g, "const seed =")
  .replace(/const others = new Map<string, NazProgressProject>\(\);/g, "const others = new Map();");
const { nazProgressProjects, nazProgressPercent, NAZ_PROGRESS_STATUS_LABELS } = new Function(
  "nazTaskStatus", "nazIsRealTaskEntry", "nazTaskAssignees", "nazTaskContentSummary", "nazTaskDecisionSource",
  `${code}; return { nazProgressProjects, nazProgressPercent, NAZ_PROGRESS_STATUS_LABELS };`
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
// Cap update mengikuti waktu status terbaru (laporan Demiurge 00:54),
// bukan waktu seed/kartu dibuat (00:59).
assert.equal(seedOnly[0].updatedAtMs, Date.parse("2026-12-10T00:54:00+07:00"));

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

// Bar progres sesuai hitungan: 4 dari 5 = 80%.
assert.equal(nazProgressPercent(4, 5), 80);
assert.equal(nazProgressPercent(0, 5), 0);
assert.equal(nazProgressPercent(5, 5), 100);
assert.equal(nazProgressPercent(0, 0), 0);
const lima = nazProgressProjects(["Albedo", "Demiurge", "CZ", "Yuri Alpha", "Sebas Tian"].map((member, i) => ({
  text: `${member}: kerjakan PR Uji`, members: [member],
  status: i < 4 ? "selesai-terverifikasi" : "belum-mulai",
  createdAtMs: Date.parse("2026-12-10T02:00:00+07:00"), summary: "Kerjakan PR Uji",
  audit: i === 3 ? [{ atMs: Date.parse("2026-12-10T03:30:00+07:00"), actor: member, action: "Status menjadi Selesai terverifikasi" }] : undefined,
}))).find((x) => x.name === "PR Uji");
assert(lima, "kartu PR Uji harus terbentuk");
assert.equal(lima.subtasks.filter((x) => x.status === "selesai").length, 4);
assert.equal(nazProgressPercent(4, lima.subtasks.length), 80);
// Cap update = waktu status terbaru (audit 03:30), bukan waktu kartu dibuat.
assert.equal(lima.updatedAtMs, Date.parse("2026-12-10T03:30:00+07:00"));

// Menu sejajar RUANG/ANGGOTA/TUGAS/ARSIP dan hanya untuk mengecek.
for (const needle of ['data-mobile-tab="progress"', ">PROGRES</span>", "PROGRES NAZARICK",
  "sub-tugas selesai", "Update terakhir:",
  "Koordinator:", "Salim-sama cukup mengecek", 'id="naz-progress-refresh-btn"',
  "Refresh progres", "naz-progress-refresh-btn\")?.addEventListener",
  "renderMobileNazProgressTab(snapshot)", "nazProgressPercent(done, p.subtasks.length)"]) {
  assert(src.includes(needle), `tidak ditemukan di main.ts: ${needle}`);
}
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
for (const needle of [".naz-progress-item", ".naz-progress-bar", ".st-progress-selesai"]) {
  assert(css.includes(needle), `tidak ditemukan di styles.css: ${needle}`);
}
console.log("test-progres: semua lolos");
