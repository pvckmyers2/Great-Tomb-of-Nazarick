// Shim web untuk @tauri-apps/api/event: listen() -> SSE /api/events.
type Handler<T> = (event: { payload: T }) => void;
let source: EventSource | null = null;
const handlers = new Map<string, Set<Handler<unknown>>>();

function ensureSource() {
  if (source) return;
  source = new EventSource("/api/events");
  for (const name of handlers.keys()) attach(name);
}
// Bila tab kembali terlihat dan koneksi SSE lama sudah tertutup (mis. lewat
// batas 240 detik saat tab ditinggal / container tidur), buat ulang koneksi
// supaya snapshot penuh — termasuk balasan yang terlewat — tampil sendiri
// tanpa Salim-sama menekan apa-apa. EventSource sendiri sudah menyambung
// ulang otomatis; ini hanya penutup celah saat ia berhenti di CLOSED.
function recreateSourceIfClosed() {
  if (!source || source.readyState !== EventSource.CLOSED) return;
  try { source.close(); } catch {}
  source = null;
  ensureSource();
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) recreateSourceIfClosed();
  });
  window.addEventListener("focus", () => recreateSourceIfClosed());
}
function attach(name: string) {
  source?.addEventListener(name, (e) => {
    let payload: unknown = null;
    try { payload = JSON.parse((e as MessageEvent).data); } catch {}
    handlers.get(name)?.forEach((h) => h({ payload }));
  });
}

export async function listen<T>(event: string, handler: Handler<T>): Promise<() => void> {
  if (!handlers.has(event)) { handlers.set(event, new Set()); if (source) attach(event); }
  handlers.get(event)!.add(handler as Handler<unknown>);
  ensureSource();
  return () => { handlers.get(event)?.delete(handler as Handler<unknown>); };
}
export async function emit(): Promise<void> {}
