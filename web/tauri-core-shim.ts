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
