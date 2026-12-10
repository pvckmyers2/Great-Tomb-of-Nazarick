# Web App Nazarick

Versi web dari app Nazarick, supaya Salim-sama bisa membuka Meja Dewan dari
browser HP tanpa app Android yang suka mati sendiri. App Android tidak berubah.

## Arsitektur

- Frontend yang sama (`src/main.ts`) dibangun dengan shim Tauri:
  `invoke()` → `POST /api/invoke`, `listen()` → SSE `/api/events`
  (`web/tauri-core-shim.ts`, `web/tauri-event-shim.ts`, `vite.web.config.ts`).
- Server Node tanpa dependensi (`web/server.mjs`) memegang state grup dan
  cookie sesi anggota di sisi server. Cookie tidak pernah dikirim ke browser;
  browser hanya melihat status login.
- Jembatan protocol (`web/protocol-bridge/`, sidecar Rust) meng-include
  `src-tauri/src/protocol_muse.rs` apa adanya — sumber kebenaran tunggal
  dengan app Android: subscribe `{delta_stream:true}` + tunggu ack, kirim
  utas terikat via `/api/chats/stream` `chat_id`, penjemput riwayat +
  diagnostik badan 200, saring event utas lain. Server mengantre rantai
  satu per satu, tanpa plafon giliran Review/A2A, saringan duplikat aktif,
  Albedo menutup Review dengan vonis + daftar revisi. Cookie hanya
  diteruskan server ke sidecar lewat pipa stdin, tidak ke browser/log.
- Gerbang kata sandi wajib: server menolak jalan tanpa
  `NAZARICK_WEB_PASSWORD`.

## Yang sudah jalan (teruji lokal)

- Halaman login kata sandi, UI Nazarick tampil, snapshot 10 anggota + grup
  Dewan Nazarick, kirim pesan grup tercatat di server, target `@nama`
  dihitung server (tanpa mention = semua), mode grup tersimpan.
- Anggota yang belum login di server mendapat bubble gagal yang terlihat
  (`needs_auth`), bukan diam.
- Rantai grup lewat mock daemon teruji (`scripts/test-web-app.mjs`):
  mention pemeriksa → balasan menyebut Albedo → Albedo menutup vonis;
  cookie tidak bocor ke snapshot. Sidecar Rust terkompilasi lokal.

## Yang BELUM jalan (jujur)

- **Balasan asli belum terbukti.** Jembatan protocol sudah tersambung dan
  teruji mock, tetapi belum pernah mengirim dengan cookie asli; itu hanya
  bisa terbukti setelah Salim-sama menempel cookie akun anggota di host
  online. Error daemon akan tampil apa adanya di bubble, bukan generik.
- **Login anggota**: alur tahap ini adalah Salim-sama menempel cookie sesi
  Muse tiap akun lewat UI terkunci (`import_account_cookies`), tersimpan
  hanya di server (`web/data/cookies.json`, izin 0600). Alur ini belum
  teruji dengan cookie asli. Browser headless per akun tidak dibuat karena
  belum realistis teruji di sini.

## Menjalankan lokal

```sh
npm run web:build
cargo build --release --manifest-path web/protocol-bridge/Cargo.toml
NAZARICK_WEB_PASSWORD='kata-sandi-anda' npm run web:start
# buka http://localhost:8787
```

## Deploy (butuh keputusan Salim-sama)

GitHub Pages hanya statis dan Supabase tidak cocok untuk server selalu hidup
dengan state sesi seperti ini, jadi web app ini butuh host container/VPS
(mis. Render, Railway, Fly.io, atau VPS sendiri). Paket siap ada di
`web/Dockerfile`. Langkahnya:

1. Buat akun di host pilihan Salim-sama (belum dibuatkan; jangan pakai
   layanan berbayar tanpa persetujuan).
2. Deploy dari repo ini dengan Dockerfile `web/Dockerfile`.
3. Isi environment `NAZARICK_WEB_PASSWORD` dengan kata sandi pilihan
   Salim-sama, dan pasang volume persisten di `/data`.
4. Buka alamat webnya dari HP, login, lalu tempel cookie tiap akun anggota.

Sampai langkah itu dilakukan, web app ini **belum online**.
