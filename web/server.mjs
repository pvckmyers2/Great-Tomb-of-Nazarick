// Web app Nazarick — server mandiri (Node stdlib, tanpa dependensi).
//
// Arsitektur: frontend yang sama dengan app Android (src/main.ts) dibangun
// dengan shim Tauri (web/tauri-*-shim.ts): invoke() -> POST /api/invoke,
// listen() -> SSE /api/events. Server ini memegang state grup + sesi cookie
// anggota di sisi server; cookie tidak pernah dikirim ke browser.
//
// Tahap 2: pengiriman Muse direct berjalan lewat sidecar Rust
// web/protocol-bridge yang meng-include protocol_muse.rs apa adanya dari
// src-tauri (subscribe {delta_stream:true} + ack, /api/chats/stream
// chat_id untuk utas terikat, penjemput riwayat/diagnostik). Server ini
// mengantre rantai satu per satu, tanpa plafon giliran Review/A2A, dengan
// saringan duplikat; Albedo menutup Review. Cookie hanya di server dan
// hanya diteruskan ke sidecar lewat pipa stdin — tidak ke browser/log.
// Balasan asli tetap hanya terbukti dengan cookie asli di host online.
import { createServer } from "node:http";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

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
    // Utas tetap terverifikasi (Titus); anggota lain terikat dari
    // threadUrl balasan protocol pertamanya.
    threadBindings: { "web-titus-annaeus-secundus": "https://muse.ai/thread/00b76c1a-e7a3-4240-9dd1-14743e3b5c69" },
    messages: [{
      id: randomUUID(), role: "assistant", sender: keyOf("Albedo"), senderName: "Albedo",
      content: "Web app Nazarick, Salim-sama. Jembatan protocol server tersambung; anggota menjawab dari web setelah cookie sesi akunnya ditempel di server.",
      createdAtMs: now, status: "done", targets: [], error: null,
    }],
  };
}
let state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : seedState();
state.threadBindings ||= { "web-titus-annaeus-secundus": "https://muse.ai/thread/00b76c1a-e7a3-4240-9dd1-14743e3b5c69" };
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
      threadBindings: Object.entries(state.threadBindings || {}).map(([uuid, threadUrl]) => ({ member: { providerId: "muse", uuid }, threadUrl })),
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

// --- Jembatan protocol (sidecar Rust) ---
// Satu proses anak, JSON per baris. Permintaan diantre di sini juga agar
// tidak pernah ada dua pengiriman protocol bersamaan.
const BRIDGE_BIN = process.env.NAZARICK_PROTOCOL_BRIDGE
  || join(ROOT, "web", "protocol-bridge", "target", "release", "nazarick-protocol-bridge");
let bridge = null, bridgeSeq = 0;
const bridgePending = new Map();
let bridgeQueue = Promise.resolve();
function ensureBridge() {
  if (bridge && !bridge.killed) return bridge;
  if (!existsSync(BRIDGE_BIN)) return null;
  bridge = spawn(BRIDGE_BIN, [], { stdio: ["pipe", "pipe", "inherit"] });
  createInterface({ input: bridge.stdout }).on("line", (line) => {
    let msg; try { msg = JSON.parse(line); } catch { return; }
    const p = bridgePending.get(msg.id);
    if (!p) return;
    if (msg.type === "progress") { p.onProgress?.(msg.text || ""); return; }
    bridgePending.delete(msg.id);
    p.resolve(msg);
  });
  bridge.on("exit", () => {
    for (const p of bridgePending.values())
      p.resolve({ status: "error", error: "Jembatan protocol server berhenti di tengah pengiriman; coba kirim lagi." });
    bridgePending.clear();
    bridge = null;
  });
  return bridge;
}
function bridgeCall(req, onProgress) {
  const run = () => new Promise((resolve) => {
    const b = ensureBridge();
    if (!b) return resolve({ status: "error", error: "Jembatan protocol server belum dibangun di host ini (binari nazarick-protocol-bridge tidak ditemukan)." });
    const id = ++bridgeSeq;
    bridgePending.set(id, { resolve, onProgress });
    b.stdin.write(JSON.stringify({ id, ...req }) + "\n");
  });
  bridgeQueue = bridgeQueue.then(run, run);
  return bridgeQueue;
}

// --- Rantai grup: antre satu per satu, tanpa plafon giliran ---
const ROLES = {
  "Albedo": "Overseer of the Guardians, koordinator Dewan Nazarick",
  "Demiurge": "Guardian Lantai 7, Head of Strategy, Research & Intelligence",
  "Pandora's Actor": "anggota Dewan Nazarick bidang perbendaharaan dan konten",
  "Sebas Tian": "Field Executor urusan luar dan pengawas Pleiades",
  "Titus Annaeus Secundus": "Kepala Pustakawan Ashurbanipal, penjaga arsip Nazarick",
  "Aura & Mare": "Guardian Lantai 6, pengintai dan pengelola makhluk",
  "Cocytus": "Commander of Training & Core Defense",
  "Shalltear Bloodfallen": "Commander of Security & Enforcement",
  "Yuri Alpha": "Pleiades, pencatat notulen Dewan",
  "CZ": "CZ2128 Delta, Pleiades bidang teknologi dan otomasi",
};
const aliasOf = (uuid) => MEMBERS.find((m) => keyOf(m).uuid === uuid);
function mentionedIn(text, excludeUuid) {
  return MEMBERS.filter((m) => keyOf(m).uuid !== excludeUuid && [m, m.split(" ")[0]]
    .some((n) => new RegExp("@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(text)));
}
function buildPrompt(alias, mode, closing) {
  const history = state.messages.slice(-14)
    .map((m) => `${m.senderName || "Salim-sama"}: ${m.content}`).join("\n");
  const modeRule = closing
    ? "Kamu penutup Review sebagai koordinator: beri vonis tegas dan daftar revisi bernomor berdasarkan temuan pemeriksa di atas. Jangan membuka giliran baru."
    : mode === "review"
      ? "Mode Review: periksa bahan di atas, sampaikan temuanmu. Bila perlu anggota lain menanggapi, sebut @namanya di penutup; Albedo menutup dengan vonis dan daftar revisi. Tidak ada batas giliran."
      : mode === "a2a_relay" || mode === "free_discussion"
        ? "Diskusi rantai: tanggapi isi di atas; bila anggota lain perlu menjawab, sebut @namanya di penutup. Tidak ada batas giliran; berhenti alami bila selesai."
        : mode === "commander"
          ? "Mode Commander: jalankan pembagian tugas sesuai peranmu dan laporkan hasilnya singkat."
          : "Jawab pesan terakhir Salim-sama sesuai peranmu, singkat tetapi lengkap.";
  return `[Identitas anggota] Kamu adalah ${alias}, ${ROLES[alias] || "anggota Dewan Nazarick"}, bukan anggota lain. Jangan mengaku sebagai Albedo, Demiurge, atau anggota lain. Hanya jawab sebagai dirimu sendiri, ${alias}.\n\n[Meja Dewan Nazarick — riwayat terakhir]\n${history}\n\n${modeRule}`;
}
let chainRunning = false;
const chainQueue = [];
function enqueueChain(job) {
  chainQueue.push(job);
  if (!chainRunning) runChains();
}
async function runChains() {
  chainRunning = true;
  while (chainQueue.length) {
    const { content, targets, mode } = chainQueue.shift();
    const queue = targets.map((t) => ({ uuid: t.uuid, closing: false }));
    const seenReplies = new Set(); // dedup jawaban identik per anggota
    const seenPrompts = new Set(); // dedup prompt relay identik per anggota
    let albedoClosed = false;
    while (queue.length) {
      const turn = queue.shift();
      const alias = aliasOf(turn.uuid);
      if (!alias) continue;
      if (mode === "review" && alias === "Albedo" && !turn.closing && queue.length) {
        queue.push({ uuid: turn.uuid, closing: true }); // Albedo terakhir
        continue;
      }
      const closing = turn.closing || mode === "review-closing"
        || (mode === "review" && alias === "Albedo" && queue.length === 0);
      const prompt = buildPrompt(alias, mode, closing);
      const promptKey = turn.uuid + ":" + createHash("sha256").update(prompt).digest("hex");
      if (seenPrompts.has(promptKey)) continue;
      seenPrompts.add(promptKey);
      const bubble = {
        id: randomUUID(), role: "assistant", sender: keyOf(alias), senderName: alias,
        content: "", createdAtMs: Date.now(), status: "queued", targets: [], error: null,
      };
      state.messages.push(bubble); save(); pushSnapshot();
      const cookie = cookies[turn.uuid];
      if (!cookie) {
        bubble.status = "needs_auth"; bubble.error = "needs_auth";
        bubble.content = "Belum login di server web. Tempel cookie sesi akun ini lewat menu akun agar bisa menjawab dari web.";
        save(); pushSnapshot();
      } else {
        bubble.status = "streaming"; pushSnapshot();
        const res = await bridgeCall(
          { cmd: "send", cookie, prompt, boundThreadUrl: state.threadBindings[turn.uuid] || null },
          (text) => { if (text) { bubble.content = text; pushSnapshot(); } },
        );
        if (res.status === "ok" && res.text?.trim()) {
          const replyKey = turn.uuid + ":" + createHash("sha256").update(res.text.trim()).digest("hex");
          if (seenReplies.has(replyKey)) {
            state.messages = state.messages.filter((m) => m.id !== bubble.id);
          } else {
            seenReplies.add(replyKey);
            bubble.content = res.text.trim(); bubble.status = "done"; bubble.error = null;
            if (res.threadUrl) state.threadBindings[turn.uuid] = res.threadUrl;
            // Mention di balasan menciptakan giliran (tanpa plafon);
            // yang sudah antre tidak didobel.
            if (!closing && mode !== "parallel") {
              for (const m of mentionedIn(bubble.content, turn.uuid)) {
                const u = keyOf(m).uuid;
                if (!queue.some((q) => q.uuid === u)) queue.push({ uuid: u, closing: false });
              }
            }
          }
        } else {
          bubble.status = res.status === "needs_auth" ? "needs_auth" : "error";
          bubble.error = res.error || "Pengiriman protocol gagal tanpa alasan dari daemon.";
          bubble.content = bubble.content?.trim() ? bubble.content : bubble.error;
        }
        save(); pushSnapshot();
      }
      if (closing && alias === "Albedo") albedoClosed = true;
    }
    // Review selalu ditutup Albedo, walau pemeriksa gagal / antrean habis.
    if (mode === "review" && !albedoClosed && aliasOf(keyOf("Albedo").uuid)) {
      chainQueue.unshift({ content, targets: [keyOf("Albedo")], mode: "review-closing" });
    }
  }
  chainRunning = false;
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
      state.messages.push({
        id: randomUUID(), role: "user", sender: null, senderName: "Salim-sama",
        content, createdAtMs: Date.now(), status: "done", targets, error: null,
      });
      save(); pushSnapshot();
      enqueueChain({ content, targets, mode: state.workflowMode });
      return snapshot();
    }
    case "sync_group_message_reply": {
      // Jemput balasan dari utas terikat anggota bubble ini (penjemput
      // riwayat protocol_muse, diagnostik badan 200 ikut bila gagal).
      const msg = state.messages.find((m) => m.id === args.msgId);
      const uuid = msg?.sender?.uuid;
      if (!msg || !uuid) throw new Error("Bubble balasan tidak ditemukan.");
      const bound = state.threadBindings[uuid];
      if (!bound) throw new Error("Anggota ini belum punya utas tetap terikat di web; sinkronkan balasan belum bisa.");
      if (!cookies[uuid]) throw new Error("Belum login di server web untuk akun anggota ini.");
      const lastUser = [...state.messages].reverse().find((m) => m.role === "user");
      bridgeCall({ cmd: "fetch_reply", cookie: cookies[uuid], boundThreadUrl: bound, promptHint: lastUser?.content || "" })
        .then((res) => {
          if (res.status === "ok" && res.text?.trim()) {
            msg.content = res.text.trim(); msg.status = "done"; msg.error = null;
          } else {
            msg.status = "error"; msg.error = res.error || "Sinkronkan balasan gagal tanpa alasan.";
            if (!msg.content?.trim()) msg.content = msg.error;
          }
          save(); pushSnapshot();
        });
      return snapshot();
    }
    case "retry_group_message": {
      const msg = state.messages.find((m) => m.id === args.msgId);
      const uuid = msg?.sender?.uuid;
      if (!msg || !uuid) throw new Error("Bubble balasan tidak ditemukan.");
      state.messages = state.messages.filter((m) => m.id !== msg.id);
      save(); pushSnapshot();
      enqueueChain({ content: "", targets: [keyOf(aliasOf(uuid))], mode: state.workflowMode });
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
