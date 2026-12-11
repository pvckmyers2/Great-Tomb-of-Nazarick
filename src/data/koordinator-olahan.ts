// Olahan koordinator (Albedo) — sumber resmi isi TUGAS & PROGRES.
//
// Perintah Salim-sama 2026-12-11 23:03 WIB (uji perangkat APK 80e61e9,
// relay Albedo 23:03 WIB): isi TUGAS/PROGRES berasal dari olahan Albedo
// (catatan resmi koordinator), bukan kartu otomatis lama; Albedo yang
// menentukan isinya. Bila `tugas` / `progres` di bawah ini berisi entri,
// halaman TUGAS / PROGRES HANYA menampilkan entri ini — kartu otomatis
// lama dan seed lama disembunyikan (data tetap tersimpan, tidak dihapus).
// Bila salah satu daftar kosong, halaman itu memakai perilaku lama sebagai
// cadangan agar tidak kosong sebelum Albedo mengisi olahannya.
//
// Isi awal = keadaan layar Salim-sama pada uji perangkat 23:00–23:02 WIB
// (relay Albedo 23:03 WIB): TUGAS hanya menampilkan 1 kartu berjalan
// ("Periksa jejak pembuatan tugas ini untuk uji audit butir 5", CZ);
// 38 kartu otomatis lama sudah disembunyikan gerbang resmi. PROGRES
// masih menunggu olahan Albedo — daftar progres di bawah ini kosong,
// jadi kartu lama (PR Tujuan Pesan, PR Jembatan ARSIP, PR Paket Bug Titus)
// tetap tampil sebagai cadangan sampai olahan masuk. Tenggat kartu CZ
// belum tercatat (tidak dikarang); Albedo melengkapinya di olahan berikut.
export const NAZ_KOORDINATOR_OLAHAN = {
  version: 1,
  updatedAt: "2026-12-11T23:03:00+07:00",
  updatedBy: "Albedo",
  tugas: [
    {
      content: "Periksa jejak pembuatan tugas ini untuk uji audit butir 5",
      assignee: "CZ",
      status: "berjalan",
      decisionSource: "Uji perangkat Salim-sama 2026-12-11 23:00–23:02 WIB (relay Albedo 23:03 WIB)",
    },
  ],
  progres: [] as Array<{
    id: string;
    name: string;
    subtasks: Array<{
      member: string;
      task: string;
      status: "belum-mulai" | "sedang-dikerjakan" | "menunggu-bukti" | "menunggu-keputusan" | "selesai";
      evidenceUrl?: string;
    }>;
  }>,
};
