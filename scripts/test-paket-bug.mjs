// Uji paket bug lima item (Albedo log 2026-12-10 02:35 WIB).
import { readFileSync } from "node:fs";
import assert from "node:assert";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const session = readFileSync(new URL("../src-tauri/src/session_manager.rs", import.meta.url), "utf8");
const pluginRs = readFileSync(new URL("../src-tauri/plugins/account-session/src/lib.rs", import.meta.url), "utf8");
const pluginKt = readFileSync(new URL(
  "../src-tauri/plugins/account-session/android/src/main/java/com/pvckmyers2/nazarick/AccountSessionPlugin.kt",
  import.meta.url), "utf8");

// (1) Unduh file Android lewat MediaStore Downloads, bukan error platform.
assert(session.includes("save_file_to_downloads"), "cabang Android harus menyimpan ke Downloads");
assert(!session.includes('#[cfg(not(desktop))]\n    {\n      let _ = (app, cache_file, suggested_name);'),
  "cabang mobile lama yang langsung error harus hilang");
assert(pluginRs.includes('"saveFileToDownloads"'));
assert(pluginKt.includes("fun saveFileToDownloads"));
assert(pluginKt.includes("MediaStore.Downloads.EXTERNAL_CONTENT_URI"));

// (2) Tautan Bukti dibuka di browser sistem (ada jalan tutup/kembali),
// tidak menavigasi WebView utama layar penuh.
assert(main.includes('a.naz-task-evidence[href]'), "tautan Bukti harus dicegat ke browser sistem");
assert(main.includes('invoke("open_external_url", { url: href })'));

// (3) Blok dobel halaman Anggota dihapus.
assert(!main.includes("<span>Tugas Dewan</span>"), "blok Tugas Dewan harus hilang dari papan");
assert(!main.includes("<span>Arsip Keputusan Titus</span>"), "blok Arsip Keputusan Titus harus hilang dari papan");

// (4) Tombol target Semua anggota dihapus; target implisit dari mention.
assert(!main.includes('data-group-target="all"'), "tombol Semua anggota harus hilang");
assert(!main.includes("groupAllMembersOff"), "logika on/off Semua anggota harus hilang");
assert(main.includes("Target implisit dari mention"));

// (5) Rangkuman penutup menunggu semua yang ditugasi mengirim atau
// dinyatakan nyangkut menurut aturan 2 menit.
assert(session.includes("Duration::from_secs(120)"), "batas 2 menit pekerja Commander");
assert(session.includes("Dinyatakan nyangkut menurut aturan 2 menit"));
assert(session.includes("join_all(worker_futs)"), "sintesis menunggu semua pekerja");
assert((session.match(/Rangkuman penutup tidak boleh menutup/g) ?? []).length >= 2,
  "aturan penutup di prompt A2A dan Diskusi Bebas");

console.log("test-paket-bug: semua lolos");
