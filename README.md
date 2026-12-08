# Great Tomb of Nazarick

App Android **Meja Dewan Nazarick** untuk Salim-sama: dua akun Muse asli yang terpisah — **Albedo** (Overseer, koordinator) dan **Demiurge** (Penjaga Lantai 7, ahli strategi) — berbicara di satu room **Dewan Nazarick**.

- Package ID Android: `com.pvckmyers2.nazarick`
- Tema: hitam pekat `#0B0B0E`, emas `#C9A227`/`#D4AF37`, putih gading `#F5F1E6`, ungu gelap `#2A1A3A`; judul Cinzel, isi Spectral. Bubble Albedo putih/emas, Demiurge ungu-hitam.
- Khusus akun Muse saja: provider lain dari base (Hark, Cue, Xiaodou, Dot, dan provider kustom) dinonaktifkan (`enabled: false`) dan tidak ditampilkan/diaktifkan di UI; kodenya dipertahankan agar build tidak rusak.
- Bahasa UI utama: Bahasa Indonesia.
- Basis: fork dari [ldjx7/multi-agent-account-manager](https://github.com/ldjx7/multi-agent-account-manager) commit `1a4a4bc`, versi 0.6.1, lisensi Apache-2.0 (lihat `LICENSE` dan `NOTICE`).

## Install APK (debug)

1. Unduh `nazarick-debug.apk` dari artifact GitHub Actions **Android Debug APK** atau file APK yang diberikan.
2. Di Android, izinkan install dari sumber tersebut bila diminta, lalu install APK-nya.
3. Buka app **Nazarick**. Instalasi baru sudah berisi dua slot akun Muse, **Albedo** dan **Demiurge**, plus room **Dewan Nazarick**.

## Login dua akun (penting: jangan tertukar)

Setiap slot memakai profil WebView Android terisolasi (`MULTI_PROFILE`) berdasarkan UUID slotnya, jadi sesi Albedo dan Demiurge tidak berbagi cookie.

1. Ketuk slot **Albedo**, login dengan akun Muse Albedo sampai masuk.
2. Kembali ke daftar anggota, ketuk slot **Demiurge**, login dengan akun Muse Demiurge.
3. Buka **Meja Dewan → Dewan Nazarick**.
4. Panggil dengan `@Albedo` atau `@Demiurge`, atau kirim ke semua anggota. Mode Paralel, Review, A2A Relay, dan Commander tersedia dari base app.

Jangan membagikan password/cookie ke siapa pun. Login hanya dilakukan Salim-sama sendiri di perangkatnya.

## Build lokal

Prasyarat: Node.js 22+, Rust stable + target Android, JDK 17, Android SDK platform 36/37, build-tools 37.0.0, NDK 28.2.13676358.

```bash
npm ci
npm run build
npm run tauri -- android init --ci --skip-targets-install
npm run tauri -- android build --debug --apk --ci
```

APK debug hasil build ada di:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/debug/
```

## Catatan

- Preset Albedo/Demiurge hanya slot kosong berlabel; belum ada sesi login di dalam repo/APK.
- Tes kirim-balas dua akun asli dilakukan setelah Salim-sama login kedua akun di APK.
- Ikon segel, avatar monogram, logo provider netral, dan suara notifikasi di repo ini dibuat khusus untuk Nazarick; aset biner bawaan base tidak dipakai apa adanya.
