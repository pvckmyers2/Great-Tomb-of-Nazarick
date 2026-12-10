// Shim web untuk @tauri-apps/api/event: listen() -> SSE /api/events.
type Handler<T> = (event: { payload: T }) => void;
let source: EventSource | null = null;
const handlers = new Map<string, Set<Handler<unknown>>>();

function ensureSource() {
  if (source) return;
  source = new EventSource("/api/events");
  for (const name of handlers.keys()) attach(name);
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
