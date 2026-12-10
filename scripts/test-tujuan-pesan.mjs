// Uji tujuan pesan (butir 6 Tingkat 1, lampu hijau 2026-12-10 01:45 WIB):
// prompt relay wajib ke utas tetap tersimpan anggota, terverifikasi ID/judul,
// tidak cocok = jangan ketik/kirim dan gagal terlihat.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const sm = readFileSync(new URL("../src-tauri/src/session_manager.rs", import.meta.url), "utf8");
const pm = readFileSync(new URL("../src-tauri/src/protocol_muse.rs", import.meta.url), "utf8");
const st = readFileSync(new URL("../src-tauri/src/storage.rs", import.meta.url), "utf8");
const mainTs = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../src/i18n.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const sa = readFileSync(new URL("../src-tauri/src/site_adapters.rs", import.meta.url), "utf8");

// Binding menyimpan judul utas tetap (mis. "Titus — Dewan Nazarick").
assert(st.includes("pub thread_title: String"), "thread_title tidak ada di binding");
assert(sm.includes("Titus — Dewan Nazarick"), "contoh judul utas Titus tidak ada");

// WebView: navigasi ke utas tersimpan + verifikasi URL dan judul sebelum ketik.
assert(sm.includes("async fn prepare_group_member_thread(") && sm.includes(") -> Result<(), String>"),
  "prepare_group_member_thread harus bisa gagal terlihat");
assert(sm.includes("Tujuan pesan tidak cocok"), "verifikasi ID utas tidak ada");
assert(sm.includes("Judul utas tidak cocok"), "verifikasi judul utas tidak ada");
assert(sm.includes("Prompt tidak diketik"), "gagal harus menghentikan pengetikan");
assert(sm.includes("if let Err(err) = self\n      .prepare_group_member_thread"),
  "pemanggil harus menampilkan error dan berhenti");

// Utas terkunci per akun: binding lama tidak ditimpa utas lain.
assert(sm.includes("Utas tetap terkunci per akun"), "penguncian utas per akun tidak ada");

// Muse adapter mengenali URL utas agar binding bisa tersimpan/terverifikasi.
assert(sa.includes('thread_url_patterns: svec(&["/thread/", "/c/", "/chat/", "chat_id=", "chatId="])'),
  "pola URL utas Muse tidak ada");

// Protocol Muse: ID utas diekstrak dan dikirim sebagai chat_id;
// binding tanpa ID utas ditolak, tidak jatuh ke chat utama.
assert(pm.includes("pub fn extract_muse_chat_id"), "ekstraksi ID utas tidak ada");
assert(pm.includes('"/api/chats/stream"') && pm.includes('Some(("chat_id", chat_id.clone()))'),
  "chat_id tidak dikirim lewat rute /api/chats");
assert(pm.includes("Prompt tidak dikirim"), "binding invalid harus menolak kirim");
assert(sm.includes("bound_thread_url.as_deref(),\n        )\n        .await\n    };\n    let outcome = auto_resolve_protocol_approvals"),
  "giliran grup harus meneruskan utas tetap tersimpan");

// Koreksi binding Titus (uji 02:18/02:21 gagal: prompt ke chat utama):
// utas resmi tercatat mengoreksi binding kosong/salah di jalur protocol
// mobile, dan binding chat utama ditolak.
assert(sm.includes("00b76c1a-e7a3-4240-9dd1-14743e3b5c69"), "ID utas resmi Titus tidak ada");
assert(sm.includes("naz_official_member_thread"), "koreksi binding resmi tidak ada");
assert(sm.includes("naz_is_main_chat_binding"), "penolakan binding chat utama tidak ada");
assert(sm.includes("binding utas menunjuk chat utama"), "gagal terlihat binding chat utama tidak ada");
assert(sm.includes("Koreksi binding tersimpan ke utas resmi sebelum prompt dikirim"),
  "koreksi binding sebelum kirim tidak ada");

// Uji ulang 10:20/10:21 gagal Terblokir + Lihat membuka main chat:
// utas resmi dikunci UUID slot Titus (bukan alias saja), switch_account
// menitipkan URL utas ke pending_open_urls, dan alasan gagal terlihat.
assert(sm.includes("71705005-0000-4000-8000-000000000005"), "kunci UUID slot Titus tidak ada");
assert(sm.includes("naz_official_member_thread_for_key(Some(member_key)"), "protocol tidak memakai kunci UUID");
assert(sm.includes("pending_open_urls.insert(key.clone(), url)"), "Lihat tidak membuka utas tetap");
assert(pm.includes("Protocol direct Muse selesai tanpa balasan"), "alasan protocol kosong tidak terlihat");
assert(mainTs.includes('escapeHtml("Gagal")'), "pill error masih generik Terblokir");
assert(mainTs.includes("Giliran gagal tanpa alasan tercatat"), "kotak alasan error tidak selalu tampil");

// Uji 10:51/10:57 gagal Page not found (log 11:02): alamat terverifikasi
// https://muse.ai/thread/<id>, app sebelumnya meminta /c/<id>.
assert(sm.includes("https://muse.ai/thread/00b76c1a-e7a3-4240-9dd1-14743e3b5c69"),
  "alamat resmi Titus harus /thread/<id>");
assert(!sm.includes("https://muse.ai/c/00b76c1a"), "alamat /c/ Titus yang salah masih ada");
assert(pm.includes('pair[0] == "thread"'), "ekstraksi ID /thread/ tidak ada");
assert(sm.includes('path.starts_with("/thread/")'), "is_direct_thread_url /thread/ tidak ada");
assert(sm.includes("alamat diminta:"), "pencatatan alamat yang diminta tidak ada");
assert(sm.includes("Alamat utas yang diminta:"), "alamat diminta tidak tampil saat gagal");
assert(sm.includes("Alamat yang diminta: {requested_url}"), "gagal buka sesi tidak menampilkan alamat");

// Uji 11:26 WIB gagal di jalan bersih; uji 11:55 WIB membuktikan daemon
// menolak kunci utas di subscribe (400). Subscribe memakai susunan yang
// diterima, kunci utas di chat_id /chat/stream, ack ditunggu, event
// disaring per utas, status/error daemon tidak dibuang.
assert(!pm.includes('sub_body["chat_id"]') && !pm.includes('sub_body["thread_id"]'),
  "subscribe masih mengirim kunci utas yang ditolak daemon 400");
assert(!pm.includes('chat_body["thread_id"]'), "thread_id asing masih dikirim");
assert(pm.includes("isi respons daemon kosong"), "isi respons penolakan subscribe tidak ditampilkan");
assert(pm.includes("utas_terikat=") && pm.includes("chat_id_event=["), "bukti utas balasan tidak tampil di diagnostik");
assert(pm.includes("if cid != bound"), "event utas lain tidak disaring");
assert(pm.includes("conn.await_subscribe_ack(Duration::from_secs(2)).await;\n  if let Some(status) = conn.diag_subscribe_status"),
  "ack subscribe tidak ditunggu sebelum prompt dikirim");
assert(pm.includes("diag_chat_status = Some(status)"), "status chat/stream dibuang");
assert(pm.includes("Protocol direct Muse ditolak daemon"), "penolakan daemon tidak terlihat");
assert(pm.includes("chat/stream reset {code}: {reason}"), "alasan reset dibuang");
assert(pm.includes("event_terlihat=["), "diagnostik event tidak tampil saat gagal");
assert(pm.includes("Diagnostik: {} saw_message_done="), "stream kosong tanpa diagnostik keadaan");


// Uji 12:11 WIB (build 113e7dd): daemon menolak chat_id di rute legacy
// ("legacy routes use session_id; use /api/chats for chat_id").
// Prompt terikat lewat /api/chats + chat_id; penolakan tegas mencoba
// bentuk berikutnya, terakhir legacy session_id; respons daemon tampil.
assert(pm.includes('format!("/api/chats/{chat_id}/stream")'), "bentuk /api/chats/<id>/stream tidak ada");
assert(pm.includes('Some(("session_id", chat_id.clone()))'), "cadangan legacy session_id tidak ada");
assert(!pm.includes('"/chat/stream".to_string(), Some(("chat_id"'),
  "chat_id masih dikirim ke rute legacy /chat/stream");
assert(pm.includes("fn muse_daemon_route_rejected"), "penjaga penolakan tegas rute tidak ada");
assert(pm.includes('msg.contains("invalid_params")'), "invalid_params daemon tidak dikenali");
assert(pm.includes("rute_dicoba=["), "rute yang dicoba/respons daemon tidak tampil saat gagal");
// Uji 12:31/12:34: balasan ada di utas terikat tapi tidak masuk grup;
// jemput riwayat live+sinkron tanpa kirim ulang, diagnostik terang,
// toast tidak generik/terpotong.
assert(pm.includes("fn extract_history_latest_reply"), "ekstraksi balasan riwayat tidak ada");
assert(pm.includes("pub async fn fetch_bound_thread_reply"), "jemput balasan utas terikat tidak ada");
assert(pm.includes("fetch_bound_history_reply(conn, &bound, prompt_hint)"), "polling riwayat di stream tidak ada");
assert(pm.includes("jemput_riwayat="), "pemulihan sambungan baru tanpa kirim ulang tidak ada");
assert(pm.includes("sambungan event terputus"), "fatal sambungan tidak tercatat di diagnostik");
assert(pm.includes("riwayat_dicoba=["), "percobaan riwayat tidak tampil di diagnostik");
assert(sm.includes("Sinkronkan balasan di mobile"), "sinkron mobile masih desktop-only");
assert(!sm.includes("群聊功能暂仅支持桌面端"), "error sinkron desktop-only masih ada");
assert(i18n.includes("Terjadi kendala: ${trimmed}"), "toast masih generik menelan alasan");
assert(css.includes(".group-error-box>span{color:#ffe4e6"), "teks diagnostik masih gelap");
assert(css.includes(".wx-top-toast-text{white-space:normal"), "toast masih terpotong satu baris");
// Review penjemput balasan ditutup 13:10 WIB, daftar revisi 1-5:
// (1) badan respons 200 dicatat, tanpa tebakan rute baru;
// (2) deteksi selesai + saring event per utas incl. session_id/channel;
// (3) sambung ulang event; (4) sinkron error rinci;
// (5) diagnostik terang, salin di bubble error, Mandarin dibersihkan.
assert(pm.includes("fn history_body_diag"), "diagnostik badan respons 200 tidak ada");
assert(pm.includes("kunci_atas=["), "kunci JSON tingkat atas tidak dicatat");
assert(pm.includes("larik_entri=["), "jumlah entri badan tidak dicatat");
assert(pm.includes("cuplikan="), "cuplikan badan terbatas tidak dicatat");
assert(pm.includes("tanpa_balasan {body_diag}"), "badan 200 tanpa balasan tidak tampil");
assert(pm.includes("fn collect_history_entry_arrays"), "parser riwayat rekursif tidak ada");
assert(pm.includes("utas_lain={body_chat_id}"), "badan utas lain tidak ditolak");
assert(pm.includes("session_id_event=["), "session_id event tidak dicatat");
assert(pm.includes('channel == "main" && is_thread == Some(false)'), "event kanal utama tidak disaring");
assert(pm.includes("diag_reconnects < 2"), "sambung ulang event tidak ada");
assert(pm.includes("sambung_ulang={}"), "hitung sambung ulang tidak tampil");
assert(pm.includes("Message::Ping"), "keepalive sambungan event tidak ada");
assert(mainTs.includes("msg.content.trim() || msg.error"), "tombol salin bubble error grup tidak ada");
assert(mainTs.includes("msg?.error ? tBackend(msg.error)"), "salin bubble error tidak menyalin alasan");
assert(i18n.includes("Bersihkan sisa teks Mandarin"), "pembersihan Mandarin error tidak ada");
assert(!pm.includes("Muse lease-vm 失败"), "error lease-vm Mandarin masih bocor");
assert(!pm.includes("连接已关闭"), "error sambungan Mandarin masih bocor");
console.log("test-tujuan-pesan: OK");
