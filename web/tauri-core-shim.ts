// Shim web untuk @tauri-apps/api/core: invoke() -> POST /api/invoke.
// Hanya dipakai build web (vite.web.config.ts); build Android tidak berubah.
export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/invoke", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cmd, args: args ?? {} }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || `Perintah ${cmd} gagal di server web.`);
  return data.result as T;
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
    btnRestore.onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files?.[0]; file.value = "";
      if (!f) return;
      try {
        const text = await f.text();
        let data: unknown;
        try { data = JSON.parse(text); } catch { throw new Error("File cadangan tidak bisa dibaca."); }
        let body: unknown = data;
        if (f.name.toLowerCase().endsWith(".maam") || (data as { magic?: string })?.magic === "MAAM_SYNC") {
          const passphrase = await askPassphrase();
          if (passphrase === null) { show("Pulihkan dibatalkan."); return; }
          body = { format: "maam", content: text, passphrase };
        }
        const res = await fetch("/api/restore", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const out = await res.json();
        if (!out.ok) throw new Error(out.error || "Pulihkan gagal.");
        const r = out.result;
        show(`Pulihkan selesai: ${r.masuk} akun masuk, ${r.dilewati} dilewati, ${r.perluLogin} masih perlu login.`);
      } catch (e) { show("Pulihkan gagal: " + String((e as Error)?.message || e)); }
    };
    box.append(btnBackup, btnRestore, file);
    document.body.append(box, note);
  };
  if (document.body) nazBackupUi();
  else document.addEventListener("DOMContentLoaded", nazBackupUi);
} catch { /* UI cadangan opsional */ }
