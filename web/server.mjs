// Web app Nazarick — server mandiri (Node stdlib, tanpa dependensi).
//
// Arsitektur: frontend yang sama dengan app Android (src/main.ts) dibangun
// dengan shim Tauri (web/tauri-*-shim.ts): invoke() -> POST /api/invoke,
// listen() -> SSE /api/events. Server ini memegang state grup + sesi cookie
// anggota di sisi server; cookie tidak pernah dikirim ke browser.
//
// Kejujuran tahap ini: pengiriman protocol Muse direct (Noise) masih hidup
// di Rust app Android (src-tauri/src/protocol_muse.rs, tanpa AppHandle) dan
// BELUM dipindah ke server ini. Pesan grup tercatat + antrean target/mode
// dihitung di server; anggota tanpa cookie tersimpan mendapat bubble gagal
// yang terlihat, anggota ber-cookie mendapat bubble "menunggu protocol"
// sampai jembatan protocol Rust disambungkan. Jangan klaim balasan jalan
// sebelum itu terbukti.
import { createServer } from "node:http";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DIST = join(ROOT, "dist-web");
const DATA_DIR = process.env.NAZARICK_WEB_DATA || join(ROOT, "web", "data");
const PORT = Number(process.env.PORT || 8787);
const PASSWORD = process.env.NAZARICK_WEB_PASSWORD || "";
if (!PASSWORD) {
  console.error("NAZARICK_WEB_PASSWORD wajib diisi; server menolak jalan tanpa gerbang kata sandi.");
  process.exit(1);
}
mkdirSync(DATA_DIR, { recursive: true });
const STATE_FILE = join(DATA_DIR, "state.json");
const COOKIE_FILE = join(DATA_DIR, "cookies.json"); // rahasia: hanya server

const MEMBERS = [
  "Albedo", "Demiurge", "Pandora's Actor", "Sebas Tian",
  "Titus Annaeus Secundus", "Aura & Mare", "Cocytus",
  "Shalltear Bloodfallen", "Yuri Alpha", "CZ",
];
const keyOf = (alias) => ({ providerId: "muse", uuid: "web-" + alias.toLowerCase().replace(/[^a-z0-9]+/g, "-") });

function seedState() {
  const now = Date.now();
  return {
    activeGroupId: "dewan-nazarick",
    workflowMode: "parallel",
    messages: [{
      id: randomUUID(), role: "assistant", sender: keyOf("Albedo"), senderName: "Albedo",
      content: "Web app Nazarick tahap awal, Salim-sama. Tampilan dan antrean grup berjalan di server; balasan anggota menunggu jembatan protocol dan login cookie tiap akun di server.",
      createdAtMs: now, status: "done", targets: [], error: null,
    }],
  };
}
let state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : seedState();
let cookies = existsSync(COOKIE_FILE) ? JSON.parse(readFileSync(COOKIE_FILE, "utf8")) : {};
const save = () => {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  writeFileSync(COOKIE_FILE, JSON.stringify(cookies), { mode: 0o600 });
  try { chmodSync(COOKIE_FILE, 0o600); } catch {}
};
save();

const sseClients = new Set();
function snapshot(notice = null) {
  return {
    platform: "web",
    providers: [{ id: "muse", name: "Muse", shortName: "Muse", enabled: true, statusText: "Web", entryUrl: "https://muse.ai", homepageUrl: "https://muse.ai", callbackOrigins: [], verifiedMethods: [] }],
    accounts: MEMBERS.map((alias, i) => ({
      providerId: "muse", uuid: keyOf(alias).uuid, alias, createdAtMs: 0, autoAlias: false,
      proxyUrl: null, timezone: "Asia/Jakarta", avatarUrl: null, quotaText: null,
      quotaPercent: null, quotaDetail: null,
      authState: cookies[keyOf(alias).uuid] ? "authenticated" : "logged_out",
      cookieExpiresAtMs: null, cookieSessionOnly: false, lightweightChat: true,
    })),
    selectedProviderId: "muse", activeAccount: null, switchingAccount: null,
    warmAccounts: [], lastCommitted: null, pendingCleanup: [], conflicts: [],
    notice, modalActive: false,
    settings: { minimizeToTray: false, globalShortcut: "", autoApprove: false, isolateSameProxyKeepAlive: false, silentSyncIntervalMins: 0, enableProtocolTransport: true, uiZoomPercent: 100 },
    globalShortcutActive: false, globalShortcutError: null,
    groupChats: [{
      id: "dewan-nazarick", name: "Dewan Nazarick",
      members: MEMBERS.map(keyOf), createdAtMs: 0, messages: state.messages,
      sharedContext: "", sharedSkills: [], memberRoles: [],
      workflowMode: state.workflowMode, maxRelayHops: 2, commander: keyOf("Albedo"),
      threadBindings: [],
    }],
    activeGroupId: state.activeGroupId, externalAgents: [],
    cueDirectChats: [], proxyPools: [], accountErrors: [],
    customProviders: [], promptTemplates: [], notes: [],
  };
}
function pushSnapshot() {
  const data = `event: manager-state-changed\ndata: ${JSON.stringify(snapshot())}\n\n`;
  for (const res of sseClients) res.write(data);
}

// Target implisit sama seperti app: @nama hanya yang disebut, tanpa mention semua.
function targetsFor(content) {
  const mentioned = MEMBERS.filter((m) => {
    const names = [m, m.split(" ")[0]];
    return names.some((n) => new RegExp("@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(content));
  });
  return (mentioned.length ? mentioned : MEMBERS).map(keyOf);
}

function handleInvoke(cmd, args = {}) {
  switch (cmd) {
    case "get_manager_state": return snapshot();
    case "select_group_chat": state.activeGroupId = args.groupId || "dewan-nazarick"; save(); return snapshot();
    case "select_provider": case "switch_account": case "set_modal_active":
    case "window_control": case "open_external_url": return snapshot();
    case "update_group_workflow":
      if (args.workflowMode) state.workflowMode = args.workflowMode;
      save(); return snapshot();
    case "clear_group_messages": state.messages = []; save(); pushSnapshot(); return snapshot();
    case "import_account_cookies": {
      // Alur login anggota tahap ini: Salim-sama menempel cookie sesi Muse
      // anggota lewat UI terkunci kata sandi; disimpan hanya di server.
      const uuid = args.uuid || "";
      const raw = String(args.rawCookies || "").trim();
      if (!uuid || !raw) throw new Error("Cookie kosong.");
      cookies[uuid] = raw; save(); pushSnapshot();
      return snapshot("Cookie anggota tersimpan di server.");
    }
    case "send_group_message": {
      const content = String(args.content || "").trim();
      if (!content) throw new Error("Pesan kosong.");
      const targets = targetsFor(content);
      const now = Date.now();
      state.messages.push({
        id: randomUUID(), role: "user", sender: null, senderName: "Salim-sama",
        content, createdAtMs: now, status: "done", targets, error: null,
      });
      for (const t of targets) {
        const alias = MEMBERS.find((m) => keyOf(m).uuid === t.uuid);
        const hasCookie = Boolean(cookies[t.uuid]);
        state.messages.push({
          id: randomUUID(), role: "assistant", sender: t, senderName: alias,
          content: hasCookie
            ? "Menunggu jembatan protocol server (cookie tersimpan; pengiriman Muse direct belum disambungkan di web)."
            : "Belum login di server web. Tempel cookie sesi akun ini lewat menu akun agar bisa menjawab dari web.",
          createdAtMs: now + 1, status: hasCookie ? "queued" : "needs_auth",
          targets: [], error: hasCookie ? null : "needs_auth",
        });
      }
      save(); pushSnapshot();
      return snapshot();
    }
    default:
      return snapshot(`Perintah "${cmd}" belum didukung di web app tahap ini.`);
  }
}

// --- Gerbang kata sandi ---
const sessionToken = createHash("sha256").update(PASSWORD + ":nazarick-web").digest("hex");
const authed = (req) => (req.headers.cookie || "").split(";").some((c) => c.trim() === `naz_web=${sessionToken}`);
const LOGIN_HTML = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Nazarick — Masuk</title>
<style>body{background:#0B0B0E;color:#F5F1E6;font-family:Georgia,serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}
form{border:1px solid #C9A227;padding:28px;border-radius:12px;background:#17142a;width:min(88vw,340px)}
h1{color:#D4AF37;letter-spacing:.2em;font-size:20px;text-align:center}
input,button{width:100%;padding:12px;margin-top:12px;border-radius:8px;box-sizing:border-box}
input{background:#0B0B0E;color:#F5F1E6;border:1px solid #C9A227}
button{background:#2A1A3A;color:#D4AF37;border:1px solid #C9A227;cursor:pointer}</style></head>
<body><form method="POST" action="/login"><h1>NAZARICK</h1>
<input type="password" name="password" placeholder="Kata sandi Salim-sama" autocomplete="current-password" autofocus>
<button type="submit">Masuk</button></form></body></html>`;

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const readBody = (req) => new Promise((resolve) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => resolve(b)); });

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/health") { res.writeHead(200, { "content-type": "application/json" }); return res.end('{"ok":true,"app":"nazarick-web"}'); }
  if (url.pathname === "/login" && req.method === "POST") {
    const body = await readBody(req);
    const given = new URLSearchParams(body).get("password") || "";
    const ok = given.length === PASSWORD.length && timingSafeEqual(Buffer.from(given), Buffer.from(PASSWORD));
    if (!ok) { res.writeHead(401, { "content-type": "text/html" }); return res.end(LOGIN_HTML); }
    res.writeHead(302, { location: "/", "set-cookie": `naz_web=${sessionToken}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000` });
    return res.end();
  }
  if (!authed(req)) { res.writeHead(401, { "content-type": "text/html" }); return res.end(LOGIN_HTML); }
  if (url.pathname === "/api/invoke" && req.method === "POST") {
    try {
      const { cmd, args } = JSON.parse(await readBody(req) || "{}");
      const result = handleInvoke(cmd, args);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: true, result }));
    } catch (e) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: false, error: String(e?.message || e) }));
    }
  }
  if (url.pathname === "/api/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    res.write(`event: manager-state-changed\ndata: ${JSON.stringify(snapshot())}\n\n`);
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }
  // Statis hasil build web (dist-web), SPA fallback ke index.html.
  let path = normalize(join(DIST, url.pathname === "/" ? "index.html" : url.pathname));
  if (!path.startsWith(DIST) || !existsSync(path)) path = join(DIST, "index.html");
  if (!existsSync(path)) { res.writeHead(503, { "content-type": "text/plain" }); return res.end("dist-web belum dibangun. Jalankan: npm run web:build"); }
  res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
  res.end(readFileSync(path));
}).listen(PORT, () => console.log(`Nazarick web di http://localhost:${PORT}`));
