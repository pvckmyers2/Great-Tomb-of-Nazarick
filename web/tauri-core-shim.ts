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
