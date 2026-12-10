# Web App Nazarick — Deploy Vercel

Versi web Meja Dewan, dibuka dari browser HP. App Android tidak berubah.
Host pilihan Salim-sama: **Vercel Hobby** (Container runtime, `Dockerfile.vercel`
di root repo). State persisten di **Supabase** karena filesystem Vercel tidak
persisten dan instance tidur saat sepi.

## Cara kerja singkat

- Frontend yang sama dengan app Android, shim Tauri → HTTP/SSE.
- Server Node + sidecar Rust protocol-bridge (mesin pengiriman yang sama
  dengan Android) jalan di container Vercel, mendengarkan `PORT` dari env.
- State grup, checkpoint antrean rantai, ARSIP/TUGAS/PROGRES, dan cookie
  anggota (**terenkripsi** AES-256-GCM) disimpan di Supabase, satu baris
  tabel `nazarick_web_state`. Cookie tidak pernah ke browser/log.
- Rantai di-checkpoint per giliran: instance mati di tengah rantai →
  request berikutnya (buka halaman/SSE menyambung ulang) me-resume antrean.
  Giliran yang sedang terkirim saat instance mati ditandai terputus dan
  tidak dikirim ulang otomatis agar tidak dobel.
- Gerbang kata sandi wajib.

## Langkah deploy untuk Salim-sama

1. **Supabase** (proyek yang sudah ada): buka SQL Editor, jalankan isi
   `web/supabase-schema.sql` sekali. Lalu di Project Settings → API catat
   **Project URL** dan **service_role key** (rahasia, hanya untuk server).
2. **Vercel**: Add New → Project → import repo `Great-Tomb-of-Nazarick`.
   Framework Preset: Other. Vercel memakai `Dockerfile.vercel` di root.
3. Isi **Environment Variables** di Vercel:
   - `NAZARICK_WEB_PASSWORD` — kata sandi pilihan Salim-sama untuk masuk web.
   - `SUPABASE_URL` — Project URL Supabase.
   - `SUPABASE_SERVICE_ROLE_KEY` — service_role key Supabase.
   - `NAZARICK_STATE_KEY` — kunci acak panjang bebas (untuk enkripsi cookie;
     jangan diganti setelah cookie tersimpan, nanti tidak terbaca).
4. Deploy. Buka alamat `*.vercel.app` dari HP, masuk dengan kata sandi,
   lalu tempel cookie sesi Muse tiap akun anggota lewat menu akun.
5. Uji: kirim `@Demiurge tes` di grup; balasan harus masuk ke grup.

## Batas jujur Vercel Hobby

- Request maks 300 detik dan instance tidur setelah sepi: membuka halaman
  setelah tidur bisa lambat bangun, dan rantai panjang berlanjut saat
  halaman dibuka lagi (checkpoint), bukan diam-diam hilang.
- Balasan asli baru terbukti setelah cookie asli ditempel di host online;
  yang teruji lokal adalah rantai mock + resume setelah restart.
- Tanpa env Supabase, server fallback ke filesystem instance dengan
  peringatan terlihat — data bisa hilang. Jangan pakai mode itu online.

## Menjalankan lokal

```sh
npm run web:build
cargo build --release --manifest-path web/protocol-bridge/Cargo.toml
NAZARICK_WEB_PASSWORD=<kata-sandi> PORT=8787 node web/server.mjs
# buka http://localhost:8787
```

## Cadangan & Pulihkan
Tombol **Cadangan** dan **Pulihkan** di kanan bawah web app memakai format
yang sama dengan app Android (`nazarick-backup` versi 1). Ekspor Cadangan
dari app Android, lalu Pulihkan file itu di web: akun dibuat/diisi cookie
sesi servernya sampai aktif tanpa login manual. Akun nama+email sama
dilewati, cookie kosong ditandai perlu login, dan hasilnya dilaporkan
(berapa masuk, dilewati, perlu login). File cadangan berisi cookie login —
simpan baik-baik, jangan dibagikan.
