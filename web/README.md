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
- Gerbang kata sandi wajib: server menolak jalan tanpa
  `NAZARICK_WEB_PASSWORD`.

## Yang sudah jalan (teruji lokal)

- Halaman login kata sandi, UI Nazarick tampil, snapshot 10 anggota + grup
  Dewan Nazarick, kirim pesan grup tercatat di server, target `@nama`
  dihitung server (tanpa mention = semua), mode grup tersimpan.
- Anggota yang belum login di server mendapat bubble gagal yang terlihat
  (`needs_auth`), bukan diam.

## Yang BELUM jalan (jujur)

- **Balasan anggota belum jalan di web.** Pengiriman Muse direct (Noise)
  masih di Rust app Android (`src-tauri/src/protocol_muse.rs`). Modul itu
  tidak terikat AppHandle, jadi bisa dipindah menjadi jembatan protocol di
  server pada tahap berikut; sampai itu terbukti, anggota ber-cookie hanya
  berstatus antre.
- **Login anggota**: alur tahap ini adalah Salim-sama menempel cookie sesi
  Muse tiap akun lewat UI terkunci (`import_account_cookies`), tersimpan
  hanya di server (`web/data/cookies.json`, izin 0600). Alur ini belum
  teruji dengan cookie asli. Browser headless per akun tidak dibuat karena
  belum realistis teruji di sini.

## Menjalankan lokal

```sh
npm run web:build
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
