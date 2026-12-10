// Uji web app Nazarick mode Vercel: gerbang kata sandi, snapshot, rantai
// protocol mock, state persisten Supabase (mock PostgREST, cookie
// terenkripsi), dan resume rantai setelah server dibunuh di tengah giliran
// (simulasi scale-to-zero). Cookie asli tidak dipakai.
import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "naz-web-"));
const mock = join(dir, "mock-bridge.mjs");
writeFileSync(mock, `#!/usr/bin/env node
import { createInterface } from "node:readline";
for await (const line of createInterface({ input: process.stdin })) {
  const req = JSON.parse(line);
  if (req.prompt?.includes("periksa bahan ini")) await new Promise(r => setTimeout(r, 3000));
  let text = "Balasan mock.";
  if (req.cmd === "fetch_reply") text = "Balasan jemputan mock.";
  else if (req.prompt?.includes("penutup Review")) text = "Vonis mock. Revisi: 1. perbaiki.";
  else if (req.prompt?.includes("Kamu adalah Demiurge")) text = "Temuan mock. @Albedo mohon vonis.";
  else if (req.prompt?.includes("Kamu adalah Albedo")) text = "Tanggapan Albedo mock.";
  console.log(JSON.stringify({ id: req.id, type: "result", status: "ok", text, threadUrl: "https://muse.ai/thread/mock-utas-1" }));
}
`);
chmodSync(mock, 0o755);

let sbRow = null;
const sb = createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  if (req.headers.authorization !== "Bearer service-mock") { res.writeHead(401); return res.end("{}"); }
  if (req.method === "GET") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(sbRow ? [{ payload: sbRow }] : [])); }
  if (req.method === "POST") { sbRow = JSON.parse(body).payload; res.writeHead(201); return res.end("[]"); }
  res.writeHead(405); res.end();
});
await new Promise(r => sb.listen(18788, r));

const port = 18787;
const env = {
  ...process.env, PORT: String(port), NAZARICK_WEB_PASSWORD: "uji",
  NAZARICK_WEB_DATA: dir, NAZARICK_PROTOCOL_BRIDGE: mock,
  SUPABASE_URL: "http://localhost:18788", SUPABASE_SERVICE_ROLE_KEY: "service-mock",
  NAZARICK_STATE_KEY: "kunci-uji-state",
};
let srv = spawn("node", ["web/server.mjs"], { env, stdio: "ignore" });
const base = `http://localhost:${port}`;
const assert = (c, m) => { if (!c) { srv.kill(); sb.close(); console.error("GAGAL:", m); process.exit(1); } };
const waitUp = async () => {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + "/api/health")).ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); }
  assert(false, "server tidak naik");
};
try {
  await waitUp();
  const health = await (await fetch(base + "/api/health")).json();
  assert(health.storage === "supabase", "health melaporkan storage supabase");
  assert((await fetch(base + "/")).status === 401, "tanpa login harus 401");
  const login = await fetch(base + "/login", { method: "POST", body: new URLSearchParams({ password: "uji" }), redirect: "manual" });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert(cookie, "login memberi cookie sesi");
  const invoke = async (cmd, args) => (await (await fetch(base + "/api/invoke", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ cmd, args }) })).json()).result;
  const msgs = async () => (await invoke("get_manager_state")).groupChats[0].messages;
  const waitFor = async (pred, label) => {
    for (let i = 0; i < 100; i++) { const m = await msgs(); if (pred(m)) return m; await new Promise(r => setTimeout(r, 100)); }
    assert(false, label);
  };
  const snap = await invoke("get_manager_state");
  assert(snap.accounts.length === 10 && snap.groupChats[0].name === "Dewan Nazarick", "snapshot 10 anggota + grup");
  await invoke("send_group_message", { groupId: "dewan-nazarick", content: "@Demiurge tes" });
  await waitFor((m) => m.at(-1).senderName === "Demiurge" && m.at(-1).status === "needs_auth",
    "mention satu anggota, gagal terlihat tanpa cookie");
  await invoke("import_account_cookies", { uuid: "web-demiurge", rawCookies: "sesi=mock-rahasia" });
  await invoke("import_account_cookies", { uuid: "web-albedo", rawCookies: "sesi=mock-rahasia-2" });
  assert(sbRow && !JSON.stringify(sbRow).includes("mock-rahasia"), "cookie di Supabase terenkripsi, bukan plaintext");
  await invoke("set_client_state", { key: "nazarick_archive", value: "[{\"uji\":1}]" });
  const cs = await (await fetch(base + "/api/client-state", { headers: { cookie } })).json();
  assert(cs.nazarick_archive === "[{\"uji\":1}]", "client state ARSIP tersinkron ke server");
  await invoke("update_group_workflow", { workflowMode: "review" });
  await invoke("send_group_message", { groupId: "dewan-nazarick", content: "@Demiurge periksa bahan ini" });
  await waitFor((m) => m.at(-1).senderName === "Demiurge" && m.at(-1).status === "streaming", "giliran Demiurge mulai");
  await new Promise(r => setTimeout(r, 300));
  srv.kill("SIGKILL");
  await new Promise(r => setTimeout(r, 300));
  srv = spawn("node", ["web/server.mjs"], { env, stdio: "ignore" });
  await waitUp();
  const done = await waitFor((m) =>
    m.some((x) => x.senderName === "Demiurge" && x.status === "error" && x.content.includes("terputus")) &&
    m.at(-1).senderName === "Albedo" && m.at(-1).content.includes("Vonis mock"),
    "resume setelah restart: terputus terlihat + Albedo menutup vonis");
  assert(done.filter((x) => x.senderName === "Demiurge" && x.content.includes("terputus")).length === 1, "tidak ada giliran dobel");
  assert(!JSON.stringify(done).includes("mock-rahasia"), "cookie anggota tidak bocor ke snapshot");

  // --- Cadangan & Pulihkan format Android (nazarick-backup v1) ---
  assert((await fetch(base + "/api/backup")).status === 401, "cadangan tanpa login harus 401");
  const backupAndroid = {
    app: "nazarick-backup", version: 1, exportedAt: Date.now(),
    accounts: [
      { name: "Demiurge", email: "demiurge@uji", proxyUrl: "", hasMetaCookies: true,
        cookies: [{ name: "sesi", value: "dari-android", domain: ".muse.ai", hostOnly: false, path: "/", secure: true, httpOnly: true }] },
      { name: "Titus Annaeus Secundus", email: "titus@uji", proxyUrl: "", hasMetaCookies: true,
        cookies: [{ name: "sesi", value: "titus-rahasia", domain: ".muse.ai", hostOnly: false, path: "/", secure: true, httpOnly: true, expirationDate: Math.floor(Date.now()/1000) + 86400 }] },
      { name: "CZ", email: "cz@uji", proxyUrl: "", hasMetaCookies: false, cookies: [] },
      { name: "Akun Uji Baru", email: "baru@uji", proxyUrl: "http://proxy-uji:8080", hasMetaCookies: true,
        cookies: [{ name: "sesi", value: "baru-rahasia", domain: ".muse.ai", path: "/", secure: true, httpOnly: true }] },
    ],
  };
  const restore = async (data) => (await (await fetch(base + "/api/restore", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(data) })).json());
  const r1 = await restore(backupAndroid);
  assert(r1.ok && r1.result.masuk === 2 && r1.result.dilewati === 1 && r1.result.perluLogin === 1,
    "pulihkan: Titus+baru masuk, Demiurge dilewati (sudah ber-cookie), CZ perlu login: " + JSON.stringify(r1));
  const snap2 = await invoke("get_manager_state");
  const titus = snap2.accounts.find((a) => a.alias === "Titus Annaeus Secundus");
  assert(titus.authState === "authenticated", "status Titus aktif sesudah pulihkan tanpa login manual");
  assert(snap2.accounts.filter((a) => a.alias === "Akun Uji Baru").length === 1, "akun baru hasil pulihkan tampil");
  assert(!JSON.stringify(snap2).includes("titus-rahasia"), "cookie hasil pulihkan tidak bocor ke snapshot");
  const r2 = await restore(backupAndroid);
  assert(r2.result.masuk === 0 && r2.result.dilewati === 3 && r2.result.perluLogin === 1,
    "pulihkan ulang tidak dobel: " + JSON.stringify(r2.result));
  const snap3 = await invoke("get_manager_state");
  assert(snap3.accounts.filter((a) => a.alias === "Akun Uji Baru").length === 1, "tidak ada akun dobel sesudah pulihkan ulang");
  const exported = await (await fetch(base + "/api/backup", { headers: { cookie } })).json();
  assert(exported.app === "nazarick-backup" && exported.version === 1 && typeof exported.exportedAt === "number",
    "ekspor web format nazarick-backup v1");
  const expTitus = exported.accounts.find((a) => a.name === "Titus Annaeus Secundus");
  assert(expTitus.email === "titus@uji" && expTitus.hasMetaCookies === true
    && expTitus.cookies.some((c) => c.name === "sesi" && c.value === "titus-rahasia"),
    "ekspor web membawa cookie lengkap Titus (round-trip)");
  const r3 = await restore(exported);
  assert(r3.result.masuk === 0, "round-trip ekspor web -> pulihkan: tidak ada yang masuk dobel");
  // Navigasi ruang chat: klik akun membuka chat akun (grup aktif lepas),
  // klik grup kembali ke grup (akun aktif lepas). Regresi gejala
  // 2026-12-10: snapshot selalu membawa activeGroupId sehingga klik
  // akun tidak pernah masuk chat.
  const navAcc = await invoke("switch_account", { providerId: "muse", uuid: "web-albedo" });
  assert(navAcc.activeAccount?.uuid === "web-albedo" && navAcc.activeGroupId === null,
    "klik akun: akun aktif tercatat, grup aktif lepas");
  const navGrp = await invoke("select_group_chat", { groupId: "dewan-nazarick" });
  assert(navGrp.activeGroupId === "dewan-nazarick" && navGrp.activeAccount === null,
    "klik grup: grup aktif tercatat, akun aktif lepas");
  console.log("test-web-app: semua lolos");
} finally { srv.kill(); sb.close(); }
