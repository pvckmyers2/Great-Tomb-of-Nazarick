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
import { createCipheriv, createDecipheriv, createHash, pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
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

// Verifikasi tujuan pakai ID utas (butir 5 panen, samakan dengan kursi
// Titus): cerminan extract_muse_chat_id di protocol_muse.rs — param
// chat_id/chatId, atau segmen path sesudah thread/c/chat. Tanpa ID
// berarti chat utama, bukan utas tetap anggota.
function extractMuseChatId(threadUrl) {
  try {
    const u = new URL(String(threadUrl || "").trim());
    const q = u.searchParams.get("chat_id") || u.searchParams.get("chatId");
    if (q?.trim()) return q.trim();
    const segs = u.pathname.split("/").filter(Boolean);
    for (let i = 0; i + 1 < segs.length; i++) {
      if ((segs[i] === "thread" || segs[i] === "c" || segs[i] === "chat") && segs[i + 1].trim()) return segs[i + 1].trim();
    }
  } catch { /* URL tidak valid = tanpa ID */ }
  return null;
}

// Jejak audit verifikasi tujuan (butir 6 panen, menutup butir 5 Tingkat 1):
// tiap keputusan verifikasi ID utas dicatat terstruktur — hanya tambah,
// tak bisa dihapus/diubah dari UI — dengan waktu, kursi, hasil, alasan.
// Maks. 200 entri terakhir; ikut persisten di Supabase lewat save().
function catatAuditVerifikasi(alias, hasil, alasan) {
  state.verificationAudit ||= [];
  state.verificationAudit.push({ atMs: Date.now(), kursi: alias, hasil, alasan });
  while (state.verificationAudit.length > 200) state.verificationAudit.shift();
}

function seedState() {
  const now = Date.now();
  return {
    activeGroupId: "dewan-nazarick",
    activeAccount: null,
    workflowMode: "parallel",
    // Utas tetap terverifikasi (Titus); anggota lain terikat dari
    // threadUrl balasan protocol pertamanya. Giliran grup hanya dikirim
    // bila utas terikatnya ber-ID (butir 5 panen, samakan kursi Titus);
    // tanpa itu giliran gagal terlihat, bukan mendarat di chat utama.
    threadBindings: { "web-titus-annaeus-secundus": "https://muse.ai/thread/00b76c1a-e7a3-4240-9dd1-14743e3b5c69" },
    messages: [{
      id: randomUUID(), role: "assistant", sender: keyOf("Albedo"), senderName: "Albedo",
      content: "Web app Nazarick, Salim-sama. Jembatan protocol server tersambung; anggota menjawab dari web setelah cookie sesi akunnya ditempel di server.",
      createdAtMs: now, status: "done", targets: [], error: null,
    }],
  };
}
// --- Penyimpanan persisten ---
// Vercel Hobby: filesystem tidak persisten dan instance scale-to-zero,
// jadi state grup/ARSIP/TUGAS/PROGRES (clientState), checkpoint rantai,
// dan cookie anggota (terenkripsi AES-256-GCM, kunci dari env) disimpan
// di Supabase lewat PostgREST dengan service-role key HANYA di server.
// Tanpa konfigurasi Supabase: fallback filesystem lokal untuk uji, dengan
// peringatan terlihat di UI/health (data hilang saat instance mati).
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const STATE_KEY = process.env.NAZARICK_STATE_KEY || "";
const useSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);
if (useSupabase && !STATE_KEY) {
  console.error("NAZARICK_STATE_KEY wajib diisi bila Supabase dipakai (enkripsi cookie anggota); server menolak jalan.");
  process.exit(1);
}
const storageWarning = useSupabase ? null
  : "Penyimpanan persisten belum dikonfigurasi (SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/NAZARICK_STATE_KEY): data hanya di filesystem instance dan bisa hilang saat server tidur/restart.";
if (storageWarning) console.warn(storageWarning);
const encKey = () => createHash("sha256").update(STATE_KEY).digest();
function encryptCookies(obj) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj), "utf8"), cipher.final()]);
  return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}
function decryptCookies(enc) {
  if (!enc) return {};
  const decipher = createDecipheriv("aes-256-gcm", encKey(), Buffer.from(enc.iv, "base64"));
  decipher.setAuthTag(Buffer.from(enc.tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(enc.data, "base64")), decipher.final()]).toString("utf8"));
}
const sbHeaders = { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}`, "content-type": "application/json" };
async function loadStore() {
  if (!useSupabase) {
    return {
      state: existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : seedState(),
      ...(() => { const raw = existsSync(COOKIE_FILE) ? JSON.parse(readFileSync(COOKIE_FILE, "utf8")) : {};
        return raw.headers ? { cookies: raw.headers, cookieObjects: raw.objects || {} } : { cookies: raw, cookieObjects: {} }; })(),
    };
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/nazarick_web_state?id=eq.main&select=payload`, { headers: sbHeaders });
  if (!res.ok) throw new Error(`Supabase load gagal (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const rows = await res.json();
  if (!rows.length) return { state: seedState(), cookies: {}, cookieObjects: {} };
  const dec = decryptCookies(rows[0].payload.cookiesEncrypted);
  return dec.headers ? { state: rows[0].payload.state, cookies: dec.headers, cookieObjects: dec.objects || {} }
    : { state: rows[0].payload.state, cookies: dec, cookieObjects: {} };
}
let { state, cookies, cookieObjects } = await loadStore();
state.threadBindings ||= { "web-titus-annaeus-secundus": "https://muse.ai/thread/00b76c1a-e7a3-4240-9dd1-14743e3b5c69" };
state.verificationAudit ||= []; // jejak audit verifikasi tujuan (butir 6 panen): hanya tambah, maks. 200 entri terakhir
state.chainJobs ||= [];
state.clientState ||= {};
state.accountMeta ||= {}; // uuid -> {name,email,proxyUrl,hasMetaCookies}
state.directChats ||= {}; // uuid -> { messages: GroupChatMessage[], threadUrl: string|null } (chat langsung web; persisten di Supabase lewat save())
state.extraAccounts ||= []; // akun hasil Pulihkan di luar 10 anggota tetap
state.activeAccount ||= null;
// Grup dan akun aktif saling eksklusif: snapshot lama selalu membawa
// activeGroupId sehingga frontend mengunci viewMode ke grup dan klik
// akun tidak pernah membuka chat akun.
if (state.activeAccount) state.activeGroupId = null;
else state.activeGroupId ||= "dewan-nazarick";
let persistChain = Promise.resolve();
function save() {
  // Checkpoint ditangkap saat save() dipanggil; penulisan diantre agar
  // tidak ada dua upsert bersamaan yang saling menimpa urutan.
  const payload = { state: structuredClone(state), cookiesEncrypted: useSupabase ? encryptCookies({ headers: cookies, objects: cookieObjects }) : null };
  const cookiesClone = { headers: { ...cookies }, objects: structuredClone(cookieObjects) };
  persistChain = persistChain.then(async () => {
    if (useSupabase) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/nazarick_web_state`, {
        method: "POST",
        headers: { ...sbHeaders, prefer: "resolution=merge-duplicates" },
        body: JSON.stringify({ id: "main", payload, updated_at: new Date().toISOString() }),
      });
      if (!res.ok) console.error(`Supabase save gagal (${res.status}): ${(await res.text()).slice(0, 200)}`);
    } else {
      writeFileSync(STATE_FILE, JSON.stringify(payload.state, null, 2));
      writeFileSync(COOKIE_FILE, JSON.stringify(cookiesClone), { mode: 0o600 });
      try { chmodSync(COOKIE_FILE, 0o600); } catch {}
    }
  }).catch((e) => console.error("save gagal:", e?.message || e));
  return persistChain;
}
await save();

const sseClients = new Set();
function snapshot(notice = null) {
  return {
    platform: "web",
    providers: [{ id: "muse", name: "Muse", shortName: "Muse", enabled: true, statusText: "Web", entryUrl: "https://muse.ai", homepageUrl: "https://muse.ai", callbackOrigins: [], verifiedMethods: [] }],
    accounts: [...MEMBERS.map((alias) => ({ alias, uuid: keyOf(alias).uuid })), ...(state.extraAccounts || [])].map(({ alias, uuid }) => ({
      providerId: "muse", uuid, alias, email: state.accountMeta?.[uuid]?.email || "", createdAtMs: 0, autoAlias: false,
      proxyUrl: state.accountMeta?.[uuid]?.proxyUrl || null, timezone: "Asia/Jakarta", avatarUrl: null, quotaText: null,
      quotaPercent: null, quotaDetail: null,
      authState: cookies[uuid] ? "authenticated" : "logged_out",
      cookieExpiresAtMs: null, cookieSessionOnly: false, lightweightChat: true,
    })),
    selectedProviderId: "muse", activeAccount: state.activeAccount || null, switchingAccount: null,
    warmAccounts: [], lastCommitted: null, pendingCleanup: [], conflicts: [],
    notice: notice ?? storageWarning, modalActive: false,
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
    cueDirectChats: directChatsSnapshot(), proxyPools: [], accountErrors: [],
    verificationAudit: state.verificationAudit || [],
    customProviders: [], promptTemplates: [], notes: [],
  };
}
function pushSnapshot() {
  const data = `event: manager-state-changed\ndata: ${JSON.stringify(snapshot())}\n\n`;
  for (const res of sseClients) res.write(data);
}

// Chat langsung web untuk renderDirectChatShell: CueDirectChatRecord per akun.
function directChatsSnapshot() {
  return Object.entries(state.directChats || {}).map(([uuid, dc]) => ({
    providerId: "muse", accountUuid: uuid,
    threadUrl: dc.threadUrl || state.threadBindings?.[uuid] || null,
    activeTopicId: null, activeTopicTitle: "Obrolan langsung", archivedTopics: [],
    messages: dc.messages || [],
  }));
}

// Target implisit sama seperti app (penegakan Commander + aturan tujuan
// pesan 2026-12-11): @nama hanya yang disebut; tanpa @, mode Commander ->
// Albedo sebagai koordinator, mode lain -> lawan bicara terakhir, bila
// tidak ada -> Albedo. Bukan siaran ke semua anggota.
function targetsFor(content, mode) {
  const mentioned = MEMBERS.filter((m) => {
    const names = [m, m.split(" ")[0]];
    return names.some((n) => new RegExp("@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(content));
  });
  if (mentioned.length) return mentioned.map(keyOf);
  if (mode === "commander") return [keyOf("Albedo")];
  const last = [...state.messages].reverse().find((m) => m.role === "assistant" && m.status === "done" && m.content?.trim() && m.sender?.uuid);
  const lastAlias = last && aliasOf(last.sender.uuid);
  if (lastAlias) return [keyOf(lastAlias)];
  return [keyOf("Albedo")];
}

// Akun yang sedang giliran di grup (bubble queued/sending/streaming):
// pengunci chat pribadi, cerminan backend native (perbaikan crash 2026-12-11).
function groupTurnFor(uuid) {
  const busy = state.messages.find((m) => m.role === "assistant" && m.sender?.uuid === uuid
    && (m.status === "queued" || m.status === "sending" || m.status === "streaming"));
  return busy ? (aliasOf(uuid) || "Anggota ini") : null;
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
// Rantai di-checkpoint ke penyimpanan persisten per giliran (state.chainJobs)
// agar tahan batas 300 detik/scale-to-zero Vercel: instance mati di tengah
// rantai -> request berikutnya me-resume antrean yang tersisa. Giliran yang
// sedang terkirim saat instance mati ditandai terputus dan TIDAK dikirim
// ulang otomatis (prompt mungkin sudah mendarat; tidak ada dobel diam-diam).
let chainRunning = false;
function enqueueChain(job) {
  state.chainJobs.push({
    content: job.content, mode: job.mode,
    queue: job.targets.map((t) => ({ uuid: t.uuid, closing: false })),
    current: null, seenReplies: [], seenPrompts: [], albedoClosed: false,
  });
  const saved = save();
  kickChain();
  return saved;
}
function kickChain() {
  if (chainRunning || !state.chainJobs.length) return;
  chainRunning = true;
  (async () => {
    try {
      while (state.chainJobs.length) {
        const job = state.chainJobs[0];
        await runJob(job);
        state.chainJobs.shift();
        if (job.mode === "review" && !job.albedoClosed) {
          // Review selalu ditutup Albedo, walau pemeriksa gagal/antrean habis.
          state.chainJobs.unshift({
            content: job.content, mode: "review-closing",
            queue: [{ uuid: keyOf("Albedo").uuid, closing: true }],
            current: null, seenReplies: [], seenPrompts: [], albedoClosed: false,
          });
        }
        await save(); pushSnapshot();
      }
    } catch (e) {
      console.error("rantai gagal:", e?.message || e);
    } finally { chainRunning = false; }
  })();
}
async function runJob(job) {
  const { mode } = job;
  while (job.queue.length || job.current) {
    if (job.current) {
      // Resume setelah instance mati di tengah giliran: tandai terputus.
      const bubble = state.messages.find((m) => m.id === job.current.bubbleId);
      if (bubble && (bubble.status === "queued" || bubble.status === "streaming")) {
        bubble.status = "error";
        bubble.error = "Giliran terputus karena server tidur/restart di tengah pengiriman; tidak dikirim ulang otomatis agar tidak dobel. Pakai Sinkronkan balasan atau kirim ulang bila perlu.";
        if (!bubble.content?.trim()) bubble.content = bubble.error;
      }
      if (job.current.closing && aliasOf(job.current.uuid) === "Albedo") job.albedoClosed = true;
      job.current = null;
      await save(); pushSnapshot();
      continue;
    }
    const turn = job.queue.shift();
    const alias = aliasOf(turn.uuid);
    if (!alias) continue;
    if (mode === "review" && alias === "Albedo" && !turn.closing && job.queue.length) {
      job.queue.push({ uuid: turn.uuid, closing: true }); // Albedo terakhir
      await save();
      continue;
    }
    const closing = turn.closing || mode === "review-closing"
      || (mode === "review" && alias === "Albedo" && job.queue.length === 0);
    const prompt = buildPrompt(alias, mode, closing);
    const promptKey = turn.uuid + ":" + createHash("sha256").update(prompt).digest("hex");
    if (job.seenPrompts.includes(promptKey)) { await save(); continue; }
    job.seenPrompts.push(promptKey);
    const bubble = {
      id: randomUUID(), role: "assistant", sender: keyOf(alias), senderName: alias,
      content: "", createdAtMs: Date.now(), status: "queued", targets: [], error: null,
    };
    state.messages.push(bubble);
    job.current = { uuid: turn.uuid, closing, bubbleId: bubble.id };
    await save(); pushSnapshot(); // checkpoint SEBELUM pengiriman
    const cookie = cookies[turn.uuid];
    const bound = state.threadBindings[turn.uuid] || null;
    if (!cookie) {
      bubble.status = "needs_auth"; bubble.error = "needs_auth";
      bubble.content = "Belum login di server web. Tempel cookie sesi akun ini lewat menu akun agar bisa menjawab dari web.";
    } else if (bound && !extractMuseChatId(bound)) {
      // Utas tetap tersimpan tanpa ID = chat utama: jangan kirim.
      catatAuditVerifikasi(alias, "tanpa-id", `Utas tetap tersimpan (${bound}) bukan utas ber-ID; giliran ditolak, prompt tidak dikirim.`);
      bubble.status = "error";
      bubble.error = `Tujuan pesan tidak cocok: utas tetap tersimpan (${bound}) bukan utas ber-ID. Prompt tidak dikirim.`;
      bubble.content = bubble.error;
    } else if (!bound) {
      // Semua kursi diverifikasi ID utasnya seperti kursi Titus: tanpa
      // utas tetap ber-ID, giliran grup tidak dikirim ke chat utama.
      // Pulihkan ikatan lewat satu chat langsung anggota ini di web.
      catatAuditVerifikasi(alias, "tanpa-binding", "Belum punya utas tetap ber-ID di web; giliran ditolak, prompt tidak dikirim ke chat utama.");
      bubble.status = "error";
      bubble.error = `Tujuan pesan tidak terverifikasi: ${alias} belum punya utas tetap ber-ID di web. Prompt tidak dikirim ke chat utama. Buka chat langsung anggota ini sekali agar utasnya terikat, lalu coba lagi.`;
      bubble.content = bubble.error;
    } else {
      catatAuditVerifikasi(alias, "cocok", `ID utas terverifikasi: ${extractMuseChatId(bound)}; giliran dilanjutkan.`);
      bubble.status = "streaming"; pushSnapshot();
      const res = await bridgeCall(
        { cmd: "send", cookie, prompt, boundThreadUrl: state.threadBindings[turn.uuid] || null },
        (text) => { if (text) { bubble.content = text; pushSnapshot(); } },
      );
      if (res.status === "ok" && res.text?.trim()) {
        const replyKey = turn.uuid + ":" + createHash("sha256").update(res.text.trim()).digest("hex");
        if (job.seenReplies.includes(replyKey)) {
          state.messages = state.messages.filter((m) => m.id !== bubble.id);
        } else {
          job.seenReplies.push(replyKey);
          bubble.content = res.text.trim(); bubble.status = "done"; bubble.error = null;
          if (res.threadUrl && extractMuseChatId(res.threadUrl)) state.threadBindings[turn.uuid] = res.threadUrl;
          if (!closing && mode !== "parallel") {
            for (const m of mentionedIn(bubble.content, turn.uuid)) {
              const u = keyOf(m).uuid;
              if (!job.queue.some((q) => q.uuid === u)) job.queue.push({ uuid: u, closing: false });
            }
          }
        }
      } else {
        bubble.status = res.status === "needs_auth" ? "needs_auth" : "error";
        bubble.error = res.error || "Pengiriman protocol gagal tanpa alasan dari daemon.";
        bubble.content = bubble.content?.trim() ? bubble.content : bubble.error;
      }
    }
    if (closing && alias === "Albedo") job.albedoClosed = true;
    job.current = null;
    await save(); pushSnapshot(); // checkpoint SESUDAH giliran
  }
}


// --- Cadangan & Pulihkan (format sama dengan app Android) ---
// {app:"nazarick-backup",version:1,exportedAt:<ms>,accounts:[{name,email,
// proxyUrl,hasMetaCookies,cookies:[cookie lengkap]}]}. Catatan verifikasi:
// format ini tidak ditemukan di kode Android repo ini (cadangan bawaannya
// .maam terenkripsi); format di atas diikuti persis sesuai arahan, dan
// objek cookie mengikuti format_exported_cookies_json di platform.rs
// (name,value,domain,hostOnly,path,secure,httpOnly,sameSite,expirationDate).
function normalizeCookieObjects(input) {
  const nowSecs = Math.floor(Date.now() / 1000);
  const out = []; const seen = new Map();
  const push = (o) => {
    if (!o || typeof o.name !== "string" || typeof o.value !== "string" || !o.name.trim()) return;
    const exp = Number(o.expirationDate ?? o.expires ?? o.expiry ?? 0);
    if (exp && exp <= nowSecs) return; // cookie kedaluwarsa tidak dihitung aktif
    const domain = typeof o.domain === "string" && o.domain ? o.domain : ".muse.ai";
    const path = typeof o.path === "string" && o.path ? o.path : "/";
    const item = { name: o.name, value: o.value, domain, hostOnly: o.hostOnly ?? o.host_only ?? !domain.startsWith("."), path, secure: o.secure ?? true, httpOnly: o.httpOnly ?? o.http_only ?? false };
    const ss = o.sameSite ?? o.same_site; if (ss) item.sameSite = ss;
    if (exp) item.expirationDate = exp;
    const k = item.name + "|" + domain + "|" + path;
    if (seen.has(k)) out[seen.get(k)] = item; else { seen.set(k, out.length); out.push(item); }
  };
  if (Array.isArray(input)) input.forEach(push);
  else if (typeof input === "string") {
    const raw = input.trim();
    if (raw.startsWith("[") || raw.startsWith("{")) {
      try { const v = JSON.parse(raw); (Array.isArray(v) ? v : v.cookies || []).forEach(push); } catch {}
    } else {
      for (const seg of raw.split(";")) {
        const i = seg.indexOf("="); if (i <= 0) continue;
        push({ name: seg.slice(0, i).trim(), value: seg.slice(i + 1).trim() });
      }
    }
  }
  return out;
}
const cookieHeaderOf = (objs) => objs.map((c) => `${c.name}=${c.value}`).join("; ");
function allAccounts() {
  return [...MEMBERS.map((alias) => ({ alias, uuid: keyOf(alias).uuid })), ...(state.extraAccounts || [])];
}
function buildBackup() {
  return {
    app: "nazarick-backup", version: 1, exportedAt: Date.now(),
    accounts: allAccounts().map(({ alias, uuid }) => {
      const meta = state.accountMeta[uuid] || {};
      const objs = cookieObjects[uuid]?.length ? cookieObjects[uuid]
        : cookies[uuid] ? normalizeCookieObjects(cookies[uuid]) : [];
      return {
        name: meta.name || alias, email: meta.email || "",
        proxyUrl: meta.proxyUrl || "", hasMetaCookies: objs.length > 0,
        cookies: objs,
      };
    }),
  };
}
async function restoreBackup(data) {
  if (!data || data.app !== "nazarick-backup" || !Array.isArray(data.accounts))
    throw new Error('File bukan cadangan Nazarick (app harus "nazarick-backup" dengan accounts).');
  let masuk = 0, dilewati = 0, perluLogin = 0;
  const detail = { masuk: [], dilewati: [], perluLogin: [] };
  for (const acc of data.accounts) {
    const name = String(acc?.name || "").trim();
    const email = String(acc?.email || "").trim();
    if (!name) { dilewati++; continue; }
    const objs = normalizeCookieObjects(acc.cookies);
    // Cari akun sama: nama+email persis dulu, lalu nama anggota tetap.
    let target = allAccounts().find(({ alias, uuid }) =>
      (state.accountMeta[uuid]?.name || alias).toLowerCase() === name.toLowerCase()
      && (state.accountMeta[uuid]?.email || "").toLowerCase() === email.toLowerCase());
    if (!target) {
      const byName = allAccounts().find(({ alias }) => alias.toLowerCase() === name.toLowerCase());
      // Nama sama tapi email beda dan sudah ber-cookie: akun berbeda, buat baru.
      const knownEmail = (state.accountMeta[byName?.uuid]?.email || "").toLowerCase();
      if (byName && !(cookies[byName.uuid] && email && knownEmail && knownEmail !== email.toLowerCase())) target = byName;
    }
    if (!target) {
      target = { alias: name, uuid: "web-restore-" + randomUUID().slice(0, 8) };
      state.extraAccounts.push(target);
    }
    state.accountMeta[target.uuid] = {
      name, email: email || state.accountMeta[target.uuid]?.email || "",
      proxyUrl: String(acc.proxyUrl || state.accountMeta[target.uuid]?.proxyUrl || ""),
      hasMetaCookies: objs.length > 0,
    };
    if (!objs.length) { perluLogin++; detail.perluLogin.push(name); continue; }
    if (cookies[target.uuid]) { dilewati++; detail.dilewati.push(name); continue; }
    cookies[target.uuid] = cookieHeaderOf(objs);
    cookieObjects[target.uuid] = objs;
    masuk++; detail.masuk.push(name);
  }
  await save(); pushSnapshot();
  return { masuk, dilewati, perluLogin, detail };
}

// Pulihkan file .maam (cadangan terenkripsi bawaan app Android lama):
// envelope EncryptedSyncEnvelope di src-tauri/src/sync_bundle.rs —
// magic MAAM_SYNC v1, PBKDF2-HMAC-SHA256 (iterations dari envelope),
// AES-256-GCM (tag 16 byte di ekor ciphertext). Payload SyncBundlePayload:
// accounts[] (providerId/uuid/alias/proxyUrl) + accountCookies berkunci
// "provider:uuid" berisi ImportedCookieSpec (name/value/domain/path/
// secure/httpOnly/sameSite/maxAgeSecs). Passphrase hanya dipakai sesaat
// untuk dekripsi di server: tidak dilog, tidak disimpan. Dekripsi gagal
// (passphrase salah/file rusak) -> error sebelum state disentuh sama sekali.
function decryptMaam(content, passphrase) {
  const pass = String(passphrase ?? "").trim();
  if (pass.length < 4) throw new Error("Passphrase cadangan .maam wajib diisi (minimal 4 karakter, sama seperti saat Export backup di Android).");
  if (Buffer.byteLength(pass) > 256) throw new Error("Passphrase cadangan .maam terlalu panjang.");
  let env = content;
  if (typeof content === "string") {
    if (content.length > 16 * 1024 * 1024) throw new Error("File cadangan .maam terlalu besar.");
    try { env = JSON.parse(content.trim()); } catch { throw new Error("File bukan cadangan .maam yang valid."); }
  }
  if (!env || env.magic !== "MAAM_SYNC" || env.version !== 1)
    throw new Error("File bukan cadangan .maam Nazarick (magic MAAM_SYNC versi 1 tidak ditemukan).");
  if (env.cipher !== "aes-256-gcm" || env.kdf !== "pbkdf2-sha256")
    throw new Error("Algoritme enkripsi cadangan .maam tidak didukung.");
  const iterations = Number(env.iterations);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 1_000_000)
    throw new Error("Parameter enkripsi cadangan .maam tidak valid.");
  const salt = Buffer.from(String(env.saltB64 || ""), "base64");
  const nonce = Buffer.from(String(env.nonceB64 || ""), "base64");
  const ciphertext = Buffer.from(String(env.ciphertextB64 || ""), "base64");
  if (!salt.length || nonce.length !== 12 || ciphertext.length <= 16)
    throw new Error("File cadangan .maam rusak (salt/nonce/ciphertext tidak valid).");
  const key = pbkdf2Sync(pass, salt, iterations, 32, "sha256");
  let plaintext;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
    plaintext = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  } catch {
    throw new Error("Passphrase cadangan .maam salah atau file rusak; tidak ada akun yang diubah.");
  }
  let payload;
  try { payload = JSON.parse(plaintext.toString("utf8")); } catch { throw new Error("Isi cadangan .maam tidak bisa dibaca."); }
  if (!payload || !Array.isArray(payload.accounts))
    throw new Error("Isi cadangan .maam tidak berisi daftar akun.");
  return payload;
}
function maamToBackup(payload) {
  const accountCookies = payload.accountCookies || {};
  const nowSecs = Math.floor(Date.now() / 1000);
  return {
    app: "nazarick-backup", version: 1, exportedAt: payload.exportedAtMs || Date.now(),
    accounts: payload.accounts
      .filter((acc) => !acc?.providerId || acc.providerId === "muse")
      .map((acc) => {
        const specs = accountCookies[`${acc.providerId || "muse"}:${acc.uuid}`]
          || Object.entries(accountCookies).find(([k]) => k.endsWith(":" + acc.uuid))?.[1] || [];
        return {
          name: String(acc.alias || "").trim(), email: "",
          proxyUrl: acc.proxyUrl || "", hasMetaCookies: specs.length > 0,
          cookies: specs.map((c) => ({
            name: c.name, value: c.value, domain: c.domain, path: c.path || "/",
            secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite || undefined,
            ...(c.maxAgeSecs != null ? { expirationDate: nowSecs + Number(c.maxAgeSecs) } : {}),
          })),
        };
      }),
  };
}

async function handleInvoke(cmd, args = {}) {
  switch (cmd) {
    case "get_manager_state": return snapshot();
    case "select_group_chat":
      state.activeGroupId = args.groupId || "dewan-nazarick";
      state.activeAccount = null;
      save(); return snapshot();
    case "switch_account":
      // Klik akun harus benar-benar membuka chat akun: catat akun aktif
      // dan lepas grup aktif, kalau tidak frontend tetap di view grup.
      // Pengunci tabrakan sesi: akun yang sedang giliran di grup tidak
      // dibuka sesi pribadinya sampai gilirannya selesai.
      if (args.uuid) {
        const busyAlias = groupTurnFor(args.uuid);
        if (busyAlias) throw new Error(`${busyAlias} sedang membalas di grup — chat pribadinya terkunci sampai gilirannya selesai.`);
        state.activeAccount = { providerId: args.providerId || "muse", uuid: args.uuid };
        state.activeGroupId = null;
        save();
      }
      return snapshot();
    case "select_provider":
      state.activeGroupId = null;
      save(); return snapshot();
    case "set_modal_active":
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
      const objs = normalizeCookieObjects(raw); cookies[uuid] = objs.length ? cookieHeaderOf(objs) : raw; if (objs.length) cookieObjects[uuid] = objs; await save(); pushSnapshot();
      return snapshot("Cookie anggota tersimpan di server.");
    }
    case "send_group_message": {
      const content = String(args.content || "").trim();
      if (!content) throw new Error("Pesan kosong.");
      const targets = targetsFor(content, state.workflowMode);
      state.messages.push({
        id: randomUUID(), role: "user", sender: null, senderName: "Salim-sama",
        content, createdAtMs: Date.now(), status: "done", targets, error: null,
      });
      pushSnapshot();
      await enqueueChain({ content, targets, mode: state.workflowMode });
      return snapshot();
    }
    case "sync_group_message_reply": {
      // Jemput balasan dari utas terikat anggota bubble ini (penjemput
      // riwayat protocol_muse, diagnostik badan 200 ikut bila gagal).
      const msg = state.messages.find((m) => m.id === args.msgId);
      const uuid = msg?.sender?.uuid;
      if (!msg || !uuid) throw new Error("Bubble balasan tidak ditemukan.");
      const bound = state.threadBindings[uuid];
      if (!bound) { catatAuditVerifikasi(aliasOf(uuid), "tanpa-binding", "Belum punya utas tetap terikat di web; sinkronkan balasan ditolak."); await save(); throw new Error("Anggota ini belum punya utas tetap terikat di web; sinkronkan balasan belum bisa."); }
      if (!extractMuseChatId(bound)) { catatAuditVerifikasi(aliasOf(uuid), "tanpa-id", `Utas tetap tersimpan (${bound}) bukan utas ber-ID; sinkronkan balasan ditolak.`); await save(); throw new Error("Utas tetap tersimpan anggota ini bukan utas ber-ID; sinkronkan balasan belum bisa."); }
      if (!cookies[uuid]) throw new Error("Belum login di server web untuk akun anggota ini.");
      catatAuditVerifikasi(aliasOf(uuid), "cocok", `ID utas terverifikasi: ${extractMuseChatId(bound)}; sinkronkan balasan dilanjutkan.`);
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
    case "set_client_state": {
      // ARSIP/TUGAS/PROGRES frontend (localStorage nazarick_*) disinkronkan
      // ke server agar ikut persisten di Supabase, bukan hanya di browser HP.
      const k = String(args.key || "");
      if (!k.startsWith("nazarick_")) throw new Error("Kunci client state tidak dikenal.");
      const v = String(args.value ?? "");
      if (v.length > 2_000_000) throw new Error("Client state terlalu besar.");
      state.clientState[k] = v;
      await save();
      return snapshot();
    }
    case "send_direct_message": {
      // Chat masing-masing di web (mis. ke Albedo): kirim isi mentah ke utas
      // terikat akun itu lewat jembatan protocol, seperti native
      // (session_manager.rs send_direct_message: trim, maks 20000 karakter).
      // Pengiriman diantre di bridgeCall yang sama dengan rantai grup, jadi
      // tidak pernah ada dua pengiriman protocol bersamaan.
      const uuid = String(args.uuid || "");
      const content = String(args.content || "").trim().slice(0, 20000);
      if (args.attachments?.length) throw new Error("Lampiran belum didukung di chat langsung web tahap ini; kirim teks saja.");
      const target = allAccounts().find((a) => a.uuid === uuid);
      if (!target) throw new Error("Akun tujuan tidak dikenal.");
      if (!content) throw new Error("Pesan kosong.");
      const busyAlias = groupTurnFor(uuid);
      if (busyAlias) throw new Error(`${busyAlias} sedang membalas di grup — chat pribadinya terkunci sampai gilirannya selesai.`);
      const cookie = cookies[uuid];
      if (!cookie) throw new Error("Belum login di server web untuk akun anggota ini; tempel dulu cookie sesinya lewat menu akun.");
      state.directChats ||= {};
      const chat = (state.directChats[uuid] ||= { messages: [], threadUrl: state.threadBindings[uuid] || null });
      const boundDirect = chat.threadUrl || state.threadBindings[uuid] || null;
      if (boundDirect && !extractMuseChatId(boundDirect)) { catatAuditVerifikasi(target.alias, "tanpa-id", `Utas tetap tersimpan (${boundDirect}) bukan utas ber-ID; pesan langsung ditolak, tidak dikirim.`); await save(); throw new Error(`Tujuan pesan tidak cocok: utas tetap tersimpan (${boundDirect}) bukan utas ber-ID. Pesan tidak dikirim.`); }
      if (boundDirect) catatAuditVerifikasi(target.alias, "cocok", `ID utas terverifikasi: ${extractMuseChatId(boundDirect)}; pesan langsung dilanjutkan.`);
      chat.messages.push({
        id: randomUUID(), role: "user", sender: null, senderName: "Salim-sama",
        content, createdAtMs: Date.now(), status: "done", targets: [], error: null,
      });
      const bubble = {
        id: randomUUID(), role: "assistant", sender: keyOf(target.alias), senderName: target.alias,
        content: "", createdAtMs: Date.now(), status: "streaming", targets: [], error: null,
      };
      chat.messages.push(bubble);
      await save(); pushSnapshot();
      const res = await bridgeCall(
        { cmd: "send", cookie, prompt: content, boundThreadUrl: chat.threadUrl || state.threadBindings[uuid] || null },
        (text) => { if (text) { bubble.content = text; pushSnapshot(); } },
      );
      if (res.status === "ok" && res.text?.trim()) {
        bubble.content = res.text.trim(); bubble.status = "done"; bubble.error = null;
        if (res.threadUrl && extractMuseChatId(res.threadUrl)) { chat.threadUrl = res.threadUrl; state.threadBindings[uuid] = res.threadUrl; }
      } else {
        bubble.status = res.status === "needs_auth" ? "needs_auth" : "error";
        bubble.error = res.error || "Pengiriman protocol gagal tanpa alasan dari daemon.";
        if (!bubble.content?.trim()) bubble.content = bubble.error;
      }
      await save(); pushSnapshot();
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
  if (url.pathname === "/api/health") {
    // Ping/monitor yang membangunkan container ikut me-resume rantai grup
    // ter-checkpoint (resume-only; menyuntik pesan baru tetap butuh auth).
    kickChain();
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, app: "nazarick-web", storage: useSupabase ? "supabase" : "file", warning: storageWarning }));
  }
  if (url.pathname === "/login" && req.method === "POST") {
    const body = await readBody(req);
    const given = new URLSearchParams(body).get("password") || "";
    const ok = given.length === PASSWORD.length && timingSafeEqual(Buffer.from(given), Buffer.from(PASSWORD));
    if (!ok) { res.writeHead(401, { "content-type": "text/html" }); return res.end(LOGIN_HTML); }
    res.writeHead(302, { location: "/", "set-cookie": `naz_web=${sessionToken}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000` });
    return res.end();
  }
  if (!authed(req)) {
    // Jalur /api/* harus menjawab JSON, bukan halaman login HTML: shim
    // invoke() mem-parse JSON, dan HTML di sini dulu melempar SyntaxError
    // "Unexpected token '<'" yang tampil sebagai banner dan mengganjal
    // pembukaan ruang Dewan. Halaman biasa tetap mendapat LOGIN_HTML.
    if (url.pathname.startsWith("/api/")) {
      res.writeHead(401, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: false, error: "Sesi web habis atau belum login; muat ulang halaman dan masuk lagi." }));
    }
    res.writeHead(401, { "content-type": "text/html" }); return res.end(LOGIN_HTML);
  }
  kickChain(); // resume rantai ter-checkpoint setelah scale-to-zero/restart
  if (url.pathname === "/api/client-state" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(state.clientState || {}));
  }
  if (url.pathname === "/api/backup" && req.method === "GET") {
    // Berisi cookie login: hanya di balik gerbang kata sandi, tidak di-log.
    res.writeHead(200, { "content-type": "application/json", "content-disposition": `attachment; filename="nazarick-backup-${new Date().toISOString().slice(0, 10)}.json"`, "cache-control": "no-store" });
    return res.end(JSON.stringify(buildBackup(), null, 2));
  }
  if (url.pathname === "/api/restore" && req.method === "POST") {
    try {
      const data = JSON.parse(await readBody(req) || "{}");
      // Dua jalur: JSON nazarick-backup langsung, atau file .maam
      // terenkripsi ({format:"maam",content,passphrase} / envelope MAAM_SYNC).
      const backup = data?.format === "maam" || data?.magic === "MAAM_SYNC"
        ? maamToBackup(decryptMaam(data.content ?? data, data.passphrase))
        : data;
      const result = await restoreBackup(backup);
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      return res.end(JSON.stringify({ ok: true, result }));
    } catch (e) {
      res.writeHead(400, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: false, error: String(e?.message || e) }));
    }
  }
  if (url.pathname === "/api/invoke" && req.method === "POST") {
    try {
      const { cmd, args } = JSON.parse(await readBody(req) || "{}");
      const result = await handleInvoke(cmd, args);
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
    // Heartbeat + tutup sebelum batas 300 detik Vercel; EventSource browser
    // menyambung ulang otomatis dan sambungan baru me-resume rantai.
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 25_000);
    const maxMs = Number(process.env.NAZARICK_SSE_MAX_MS || 240_000);
    const closer = setTimeout(() => res.end(), maxMs);
    req.on("close", () => { sseClients.delete(res); clearInterval(heartbeat); clearTimeout(closer); });
    return;
  }
  // Statis hasil build web (dist-web), SPA fallback ke index.html.
  let path = normalize(join(DIST, url.pathname === "/" ? "index.html" : url.pathname));
  if (!path.startsWith(DIST) || !existsSync(path)) path = join(DIST, "index.html");
  if (!existsSync(path)) { res.writeHead(503, { "content-type": "text/plain" }); return res.end("dist-web belum dibangun. Jalankan: npm run web:build"); }
  res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" });
  res.end(readFileSync(path));
}).listen(PORT, () => { console.log(`Nazarick web di http://localhost:${PORT}`); kickChain(); });
