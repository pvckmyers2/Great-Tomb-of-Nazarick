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
  .replace(/function nazProgressClosedIds\(\)[\s\S]*?function nazProgressProjects/, "function nazProgressProjects")
  .replace(/function nazProgressProjects\(tasks: NazTaskEntry\[\], closedIds: string\[\] = \[\]\): NazProgressProject\[\]/g, "function nazProgressProjects(tasks, closedIds = [])")
  .replace(/\(s: NazProgressStatus\)/g, "(s)")
  .replace(/const seed: NazProgressProject =/g, "const seed =")
  .replace(/const seedTujuanPesan: NazProgressProject =/g, "const seedTujuanPesan =")
  .replace(/const seedJembatanArsip: NazProgressProject =/g, "const seedJembatanArsip =")
  .replace(/const seedPaketBugTitus: NazProgressProject =/g, "const seedPaketBugTitus =")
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

// Jembatan log: status resmi Albedo 01:41 tampil di kartu PR ARSIP/TUGAS
// (5 dari 5 Selesai), dan kartu PR Tujuan Pesan (pembagian 01:45) terbuka.
const seedOnly = nazProgressProjects([]);
assert.equal(seedOnly.length, 4);
assert.equal(seedOnly[0].name, "PR ARSIP/TUGAS");
assert.equal(seedOnly[0].coordinator, "Albedo");
assert.deepEqual(seedOnly[0].subtasks.map((x) => x.member),
  ["Titus Annaeus Secundus", "Demiurge", "Yuri Alpha", "CZ", "Sebas Tian"]);
assert(seedOnly[0].subtasks.every((x) => x.status === "selesai"), "status resmi 5 dari 5 harus tampil");
assert.equal(nazProgressPercent(5, seedOnly[0].subtasks.length), 100);
assert(seedOnly[0].subtasks[1].evidenceUrl.endsWith("/commit/8fc66e8"));
// Cap update mengikuti penetapan resmi 01:41, bukan laporan lama 00:54.
assert.equal(seedOnly[0].updatedAtMs, Date.parse("2026-12-10T01:41:00+07:00"));
const tujuan = seedOnly[1];
assert.equal(tujuan.name, "PR Tujuan Pesan");
assert.equal(tujuan.coordinator, "Albedo");
assert.deepEqual(tujuan.subtasks.map((x) => [x.member, x.status]), [
  ["Demiurge", "menunggu-bukti"],
  ["Titus Annaeus Secundus", "selesai"],
  ["CZ", "belum-mulai"],
  ["Yuri Alpha", "belum-mulai"],
  ["Sebas Tian", "belum-mulai"],
], "yang belum terbukti tidak dikarang selesai");
assert(tujuan.subtasks[0].evidenceUrl.endsWith("/commit/f053e1e"));
assert.equal(tujuan.subtasks[1].updatedAtMs, Date.parse("2026-12-10T01:46:00+07:00"));
// Kartu pekerjaan terbuka: jembatan ARSIP + paket bug Titus lima item.
const jembatan = seedOnly[2];
assert.equal(jembatan.name, "PR Jembatan ARSIP");
assert.equal(jembatan.coordinator, "Albedo");
assert.equal(jembatan.subtasks[0].member, "Demiurge");
assert.equal(jembatan.subtasks[0].status, "sedang-dikerjakan");
const paketBug = seedOnly[3];
assert.equal(paketBug.name, "PR Paket Bug Titus");
assert.equal(paketBug.subtasks.length, 6);
assert.equal(paketBug.subtasks[0].status, "selesai");
assert(paketBug.subtasks.slice(1).every((x) => x.member === "Demiurge" && x.status === "sedang-dikerjakan"),
  "lima item paket bug sedang dikerjakan, tidak dikarang selesai");
// Tahan reset status lama dan refresh: tugas lokal basi tidak menurunkan
// status resmi, dan memanggil ulang menghasilkan kartu yang sama.
const basi = ["Titus Annaeus Secundus", "Demiurge", "Yuri Alpha", "CZ", "Sebas Tian"].map((member) => ({
  text: `${member}: kerjakan PR ARSIP/TUGAS`, members: [member], status: "belum-mulai",
  createdAtMs: Date.parse("2026-12-10T00:54:00+07:00"), summary: "Kerjakan PR ARSIP/TUGAS",
}));
for (let i = 0; i < 2; i++) {
  const refreshed = nazProgressProjects(basi);
  assert(refreshed[0].subtasks.every((x) => x.status === "selesai"), "reset lama tidak boleh menurunkan status resmi");
  assert.equal(refreshed[0].updatedAtMs, Date.parse("2026-12-10T01:41:00+07:00"));
}

// Laporan anggota memperbarui kartu contoh; penugasan lain jadi kartu sendiri.
const projects = nazProgressProjects([
  { text: "CZ: periksa teknis kartu PR ARSIP/TUGAS", members: ["CZ"], status: "berjalan",
    createdAtMs: Date.parse("2026-12-10T01:10:00+07:00"), summary: "Periksa teknis kartu" },
  { text: "Yuri Alpha: catat notulen PR Video", members: ["Yuri Alpha"], status: "selesai-terverifikasi", createdBy: "Albedo",
    createdAtMs: Date.parse("2026-12-10T01:20:00+07:00"), summary: "Catat notulen",
    evidenceUrl: "https://example.com/bukti" },
  { text: "penjelasan contoh bukan tugas", real: false, members: ["Demiurge"], status: "selesai-terverifikasi" },
]);
assert.equal(projects[0].subtasks.find((x) => x.member === "CZ").status, "selesai");
assert.equal(projects[0].updatedAtMs, Date.parse("2026-12-10T01:41:00+07:00"));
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
  createdAtMs: Date.parse("2026-12-10T02:00:00+07:00"), summary: `Kerjakan PR Uji bagian ${member}`, createdBy: "Albedo",
  audit: i === 3 ? [{ atMs: Date.parse("2026-12-10T03:30:00+07:00"), actor: member, action: "Status menjadi Selesai terverifikasi" }] : undefined,
}))).find((x) => x.name === "PR Uji");
assert(lima, "kartu PR Uji harus terbentuk");
assert.equal(lima.subtasks.filter((x) => x.status === "selesai").length, 4);
assert.equal(nazProgressPercent(4, lima.subtasks.length), 80);
// Cap update = waktu status terbaru (audit 03:30), bukan waktu kartu dibuat.
assert.equal(lima.updatedAtMs, Date.parse("2026-12-10T03:30:00+07:00"));

// Susulan: tampungan otomatis lama ditutup, hanya pembagian resmi Albedo
// per PR, teks sama tidak dobel, kartu bisa ditutup.
const tampungan = nazProgressProjects([
  { text: "Demiurge: periksa sesuatu", members: ["Demiurge"], status: "berjalan", summary: "Periksa sesuatu" },
  { text: "CZ: cek PR Video", members: ["CZ"], status: "berjalan", summary: "Cek PR Video" },
]);
assert.equal(tampungan.length, 4, "tanpa pembagian resmi Albedo tidak ada kartu baru selain kartu log");
assert(!tampungan.some((x) => x.name === "Penugasan Dewan Nazarick"));
const dobel = nazProgressProjects([
  { text: "CZ: periksa kartu PR Uji", members: ["CZ"], status: "berjalan", createdBy: "Albedo", summary: "Periksa kartu PR Uji" },
  { text: "Yuri Alpha: periksa kartu PR Uji", members: ["Yuri Alpha"], status: "selesai-terverifikasi", createdBy: "Albedo", summary: "Periksa kartu PR Uji" },
]).find((x) => x.name === "PR Uji");
assert.equal(dobel.subtasks.length, 1, "teks sama jangan dobel atas nama dua orang");
assert.equal(dobel.subtasks[0].status, "selesai");
assert.equal(nazProgressProjects([], ["pr-arsip-tugas"]).length, 3, "Tutup kartu memensiunkan kartu dari daftar aktif");
assert.equal(nazProgressProjects([], ["pr-arsip-tugas", "pr-tujuan-pesan", "pr-jembatan-arsip", "pr-paket-bug-titus"]).length, 0);

// Menu sejajar RUANG/ANGGOTA/TUGAS/ARSIP dan hanya untuk mengecek.
for (const needle of ['data-mobile-tab="progress"', ">PROGRES</span>", "PROGRES NAZARICK",
  "sub-tugas selesai", "Update terakhir:",
  "Koordinator:", "Salim-sama cukup mengecek", 'id="naz-progress-refresh-btn"',
  "Refresh progres", "naz-progress-refresh-btn\")?.addEventListener",
  "renderMobileNazProgressTab(snapshot)", "nazProgressPercent(done, p.subtasks.length)", "Tutup kartu", "data-naz-progress-close", "data-naz-progress-close-name", "nazCloseProgressCard", "nazarick_progress_closed",
  // Tutup kartu wajib konfirmasi: dialog menyebut nama kartu, ada Batal
  // dan Tutup kartu; handler tap pertama tidak langsung menutup.
  "nazConfirmCloseProgressCard", "Tutup kartu ini?", "akan ditutup dan diarsipkan dari daftar aktif PROGRES",
  'cancelBtn.textContent = "Batal"', 'confirmBtn.textContent = "Tutup kartu"']) {
  assert(src.includes(needle), `tidak ditemukan di main.ts: ${needle}`);
}
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
for (const needle of [".naz-progress-item", ".naz-progress-bar", ".st-progress-selesai", ".naz-confirm-overlay", ".naz-confirm-cancel", ".naz-confirm-ok"]) {
  assert(css.includes(needle), `tidak ditemukan di styles.css: ${needle}`);
}
assert(!src.includes("nazCloseProgressCard(id);\n      rerenderPreservingScroll"), "tap Tutup kartu tidak boleh langsung menutup tanpa konfirmasi");
console.log("test-progres: semua lolos");
