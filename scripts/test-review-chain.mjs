// Uji rantai mode Review (koreksi Salim-sama 2026-12-10: mulai sekarang).
// Cacat arsip: (1) mention satu anggota tidak menggerakkan anggota lain;
// (2) tiap anggota hanya menjawab sekali, tidak bisa menanggapi silang;
// (3) estafet mati, mention penutup pemeriksa tidak mengantrekan koordinator.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const session = readFileSync(
  new URL("../src-tauri/src/session_manager.rs", import.meta.url),
  "utf8"
);

// (1) Review jalan juga untuk satu target; mention tunggal ke pemeriksa
// menjadi tinjauan, mention tunggal ke Albedo menjadi vonis penutup.
assert(session.includes("GroupWorkflowMode::Review => {"),
  "dispatch Review tidak lagi mensyaratkan >= 2 target");
assert(!session.includes("GroupWorkflowMode::Review if dispatch_jobs.len() >= 2"),
  "syarat lama >= 2 target harus hilang");
assert(session.includes("Mention satu pemeriksa: ia meninjau"),
  "satu pemeriksa yang disebut harus meninjau");
assert(session.includes("Mention tunggal ke koordinator: langsung vonis penutup"));

// (2)+(3) Rantai antre: mention di balasan pemeriksa menciptakan giliran,
// tanggapan silang boleh berulang, penutup Albedo tetap paling akhir.
assert(session.includes("Estafet mention: @nama di balasan pemeriksa menciptakan"),
  "mention pemeriksa harus mengantrekan giliran");
assert(session.includes("Self::select_a2a_relay_targets(\n                &reply_text,"),
  "target relay Review memakai pemilih mention yang sama dengan A2A");
assert(session.includes("Tanggapan silang berjalan sebelum penutup Albedo"));
assert(session.includes("enqueue_review_closing"),
  "antrean habis harus mengantrekan penutup Albedo");
assert(session.includes("VONIS tegas (lolos / lolos dengan revisi / belum lolos)"),
  "penutup Albedo wajib vonis");
assert(session.includes("DAFTAR REVISI bernomor"),
  "penutup Albedo wajib daftar revisi");
assert(session.includes("[Aturan Review]"),
  "prompt anggota harus menjelaskan estafet mention Review");
assert(session.includes("akhiri dengan @Albedo agar koordinator memberi vonis"));

// Pengaman yang sama dengan A2A tetap berlaku.
assert(session.includes("Rantai Review berhenti sebagai pengaman anti-putaran"));
assert(session.includes("relay_turns >= A2A_RELAY_SAFEGUARD_TURNS"));
assert(session.includes("seen_replies.insert(a2a_dedup_key(&actual_key.uuid, &reply_text))"),
  "saringan jawaban identik harus berlaku di Review");
assert(session.includes("Review dihentikan karena mode diganti"),
  "ganti mode menghentikan rantai Review");
assert(session.includes("Satu pemeriksa gagal tidak membunuh rantai"),
  "kegagalan satu pemeriksa tidak membunuh rantai/penutup");

// Mode lain tidak berubah jalurnya.
assert(session.includes("GroupWorkflowMode::A2aRelay | GroupWorkflowMode::FreeDiscussion => {"));
assert(session.includes("[Aturan A2A Relay]"));
assert(session.includes("[Aturan Diskusi Bebas]"));
assert(main.includes("Review (rantai pemeriksa → vonis Albedo)"));

console.log("test-review-chain: semua lolos");
