// Shim web untuk @tauri-apps/api/core: invoke() -> POST /api/invoke.
// Hanya dipakai build web (vite.web.config.ts); build Android tidak berubah.
// Defensif terhadap jawaban non-JSON (dulu: res.json() langsung melempar
// SyntaxError "Unexpected token '<'" saat server/platform menjawab HTML —
// mis. container Vercel sedang bangun — dan banner itu mengganjal bukaan
// ruang Dewan). Sekali coba ulang untuk jawaban non-JSON/5xx, lalu pesan
// Bahasa Indonesia yang jelas, bukan string SyntaxError mentah.
export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const body = JSON.stringify({ cmd, args: args ?? {} });
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch("/api/invoke", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
    } catch {
      if (attempt === 0) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      throw new Error("Tidak bisa menghubungi server web; periksa koneksi lalu coba lagi.");
    }
    const text = await res.text();
    let data: { ok?: boolean; result?: unknown; error?: string };
    try {
      data = JSON.parse(text);
    } catch {
      if (attempt === 0 && (res.status >= 500 || res.status === 401)) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new Error("Server web menjawab bukan JSON (kemungkinan container sedang bangun atau sesi habis); muat ulang halaman dan coba lagi.");
    }
    if (!data.ok) throw new Error(data.error || `Perintah ${cmd} gagal di server web.`);
    return data.result as T;
  }
  throw new Error(`Perintah ${cmd} gagal di server web.`);
}

// Sinkronisasi ARSIP/TUGAS/PROGRES (localStorage nazarick_*) ke server agar
// persisten di Supabase, bukan hanya di browser HP. Modul ini dievaluasi
// sebelum main.ts, jadi muat sinkron dulu, lalu bungkus setItem.
try {
  const xhr = new XMLHttpRequest();
  xhr.open("GET", "/api/client-state", false);
  xhr.send();
  if (xhr.status === 200) {
    const data = JSON.parse(xhr.responseText || "{}") as Record<string, string>;
    for (const [k, v] of Object.entries(data)) {
      if (k.startsWith("nazarick_") && typeof v === "string") localStorage.setItem(k, v);
    }
  }
} catch { /* offline/belum login: pakai localStorage apa adanya */ }
const nazOrigSetItem = localStorage.setItem.bind(localStorage);
const nazPending = new Map<string, string>();
let nazTimer: ReturnType<typeof setTimeout> | null = null;
localStorage.setItem = (key: string, value: string) => {
  nazOrigSetItem(key, value);
  if (!key.startsWith("nazarick_")) return;
  nazPending.set(key, value);
  if (nazTimer) clearTimeout(nazTimer);
  nazTimer = setTimeout(() => {
    for (const [k, v] of nazPending) {
      void fetch("/api/invoke", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cmd: "set_client_state", args: { key: k, value: v } }),
      }).catch(() => {});
    }
    nazPending.clear();
  }, 800);
};

// --- Cadangan & Pulihkan (web saja) ---
// Format sama dengan app Android: nazarick-backup v1, plus file .maam
// terenkripsi bawaan Android lama (passphrase diminta lewat input
// password, hanya dikirim ke server untuk dekripsi, tidak disimpan).
// Tombol melayang di kanan bawah; file cadangan berisi cookie login,
// hanya terunduh/terunggah di balik gerbang kata sandi server.
// Layout layar sempit (web saja): platform web memakai shell desktop,
// di HP kolom daftar terjepit sampai baris chat tidak terbaca dan tombol
// Cadangan/Pulihkan menutupi composer. Kecilkan rail+daftar dan pindah
// tombol melayang ke bawah header agar klik/scroll/composer bebas.
try {
  const nazNarrowCss = document.createElement("style");
  nazNarrowCss.textContent = `@media (max-width:760px){
    .desktop-shell.wx-desktop .wx-rail{width:52px!important;flex:0 0 52px!important}
    .desktop-shell.wx-desktop .wx-middle-col{width:148px!important;flex:0 0 148px!important}
    .desktop-shell.wx-desktop .wx-middle-col.is-collapsed{width:0!important;flex:0 0 0!important}
    .desktop-shell.wx-desktop .wx-stage{min-width:0!important}
    #naz-backup-ui{bottom:auto!important;top:56px!important;right:8px!important}
  }
  @media (max-width:560px){
    .desktop-shell.wx-desktop .wx-rail{display:none!important}
    .desktop-shell.wx-desktop .wx-middle-col{width:140px!important;flex:0 0 140px!important}
    .desktop-shell.wx-desktop .wx-middle-col.is-collapsed{width:0!important;flex:0 0 0!important}
  }`;
  document.head.append(nazNarrowCss);
} catch { /* CSS sempit opsional */ }

try {
  const nazBackupUi = () => {
    if (document.getElementById("naz-backup-ui")) return;
    const box = document.createElement("div");
    box.id = "naz-backup-ui";
    box.style.cssText = "position:fixed;right:10px;bottom:86px;z-index:9999;display:flex;gap:6px;font-family:Georgia,serif";
    const mk = (label: string) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.style.cssText = "background:#2A1A3A;color:#D4AF37;border:1px solid #C9A227;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:12px";
      return b;
    };
    const note = document.createElement("div");
    note.style.cssText = "position:fixed;right:10px;bottom:126px;z-index:9999;max-width:82vw;background:#17142a;color:#F5F1E6;border:1px solid #C9A227;border-radius:8px;padding:9px 11px;font-size:13px;display:none";
    const show = (msg: string) => { note.textContent = msg; note.style.display = "block"; setTimeout(() => { note.style.display = "none"; }, 12000); };
    const btnBackup = mk("Cadangan");
    btnBackup.title = "Unduh file cadangan akun + cookie (format sama dengan app Android)";
    btnBackup.onclick = () => { window.location.href = "/api/backup"; };
    const btnRestore = mk("Pulihkan");
    btnRestore.title = "Pulihkan file cadangan dari app Android (JSON Nazarick atau .maam terenkripsi)";
    const file = document.createElement("input");
    file.type = "file"; file.accept = ".json,.maam,application/json"; file.style.display = "none";
    const askPassphrase = () => new Promise<string | null>((resolve) => {
      const wrap = document.createElement("div");
      wrap.style.cssText = "position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;font-family:Georgia,serif";
      const card = document.createElement("div");
      card.style.cssText = "background:#17142a;color:#F5F1E6;border:1px solid #C9A227;border-radius:12px;padding:18px;width:min(88vw,340px)";
      const title = document.createElement("div");
      title.textContent = "Passphrase cadangan .maam";
      title.style.cssText = "color:#D4AF37;font-size:16px;margin-bottom:8px";
      const hint = document.createElement("div");
      hint.textContent = "Masukkan passphrase yang sama seperti saat Export backup di Android. Passphrase hanya dipakai membuka file ini dan tidak disimpan.";
      hint.style.cssText = "font-size:13px;margin-bottom:10px";
      const input = document.createElement("input");
      input.type = "password"; input.autocomplete = "off"; input.placeholder = "Passphrase cadangan";
      input.style.cssText = "width:100%;box-sizing:border-box;padding:11px;border-radius:8px;background:#0B0B0E;color:#F5F1E6;border:1px solid #C9A227";
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:8px;margin-top:12px;justify-content:flex-end";
      const cancel = mk("Batal"); const ok = mk("Pulihkan");
      const done = (v: string | null) => { input.value = ""; wrap.remove(); resolve(v); };
      cancel.onclick = () => done(null);
      ok.onclick = () => done(input.value);
      input.onkeydown = (e) => { if (e.key === "Enter") done(input.value); if (e.key === "Escape") done(null); };
      row.append(cancel, ok); card.append(title, hint, input, row); wrap.append(card);
      document.body.append(wrap); input.focus();
    });
    const restoreFromText = async (text: string, filename = "", givenPassphrase?: string) => {
      let data: unknown;
      try { data = JSON.parse(text.trim()); } catch { throw new Error("Isi cadangan tidak bisa dibaca."); }
      let body: unknown = data;
      if (filename.toLowerCase().endsWith(".maam") || (data as { magic?: string })?.magic === "MAAM_SYNC") {
        const passphrase = givenPassphrase ?? await askPassphrase();
        if (passphrase === null) { show("Pulihkan dibatalkan."); return; }
        body = { format: "maam", content: text.trim(), passphrase };
      }
      const res = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const out = await res.json();
      if (!out.ok) throw new Error(out.error || "Pulihkan gagal.");
      const r = out.result;
      show(`Pulihkan selesai: ${r.masuk} akun masuk, ${r.dilewati} dilewati, ${r.perluLogin} masih perlu login.`);
    };
    // Panel Pulihkan: pilih file ATAU tempel teks isi .maam dari tombol
    // "Copy encrypted data" di Android (Save .maam file tidak selalu bisa
    // menyimpan ke HP) + passphrase. Teks tempelan dan passphrase hanya
    // dikirim ke server untuk dekripsi, tidak disimpan di browser.
    const openRestorePanel = () => {
      const wrap = document.createElement("div");
      wrap.style.cssText = "position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;font-family:Georgia,serif";
      const card = document.createElement("div");
      card.style.cssText = "background:#17142a;color:#F5F1E6;border:1px solid #C9A227;border-radius:12px;padding:18px;width:min(92vw,420px);max-height:92vh;overflow:auto";
      const title = document.createElement("div");
      title.textContent = "Pulihkan cadangan";
      title.style.cssText = "color:#D4AF37;font-size:16px;margin-bottom:8px";
      const hint = document.createElement("div");
      hint.textContent = "Tempel teks cadangan terenkripsi dari tombol Copy encrypted data di Android, lalu masukkan passphrase yang sama seperti saat Export backup. Atau pilih file cadangan (.maam / JSON Nazarick).";
      hint.style.cssText = "font-size:13px;margin-bottom:10px";
      const area = document.createElement("textarea");
      area.placeholder = "Tempel isi cadangan terenkripsi (.maam) di sini";
      area.rows = 5; area.autocomplete = "off"; area.spellcheck = false;
      area.style.cssText = "width:100%;box-sizing:border-box;padding:11px;border-radius:8px;background:#0B0B0E;color:#F5F1E6;border:1px solid #C9A227;font-size:12px";
      const pass = document.createElement("input");
      pass.type = "password"; pass.autocomplete = "off"; pass.placeholder = "Passphrase cadangan .maam";
      pass.style.cssText = "width:100%;box-sizing:border-box;padding:11px;margin-top:8px;border-radius:8px;background:#0B0B0E;color:#F5F1E6;border:1px solid #C9A227";
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:8px;margin-top:12px;justify-content:flex-end;flex-wrap:wrap";
      const cancel = mk("Batal"); const pick = mk("Pilih file"); const ok = mk("Pulihkan dari teks");
      const close = () => { area.value = ""; pass.value = ""; wrap.remove(); };
      cancel.onclick = close;
      pick.onclick = () => { close(); file.click(); };
      ok.onclick = async () => {
        const text = area.value.trim(); const passphrase = pass.value;
        if (!text) { show("Tempel dulu isi cadangan terenkripsinya."); return; }
        close();
        try { await restoreFromText(text, "", passphrase); }
        catch (e) { show("Pulihkan gagal: " + String((e as Error)?.message || e)); }
      };
      row.append(cancel, pick, ok); card.append(title, hint, area, pass, row); wrap.append(card);
      document.body.append(wrap); area.focus();
    };
    btnRestore.onclick = openRestorePanel;
    file.onchange = async () => {
      const f = file.files?.[0]; file.value = "";
      if (!f) return;
      try { await restoreFromText(await f.text(), f.name); }
      catch (e) { show("Pulihkan gagal: " + String((e as Error)?.message || e)); }
    };
    box.append(btnBackup, btnRestore, file);
    document.body.append(box, note);
  };
  if (document.body) nazBackupUi();
  else document.addEventListener("DOMContentLoaded", nazBackupUi);
} catch { /* UI cadangan opsional */ }
