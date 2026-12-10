// Uji web app Nazarick: gerbang kata sandi, snapshot, antrean mention,
// dan rantai protocol lewat mock daemon (jembatan palsu JSON-per-baris).
// Cookie asli tidak dipakai; balasan asli hanya terbukti di host online.
import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "naz-web-"));
const mock = join(dir, "mock-bridge.mjs");
writeFileSync(mock, `#!/usr/bin/env node
import { createInterface } from "node:readline";
for await (const line of createInterface({ input: process.stdin })) {
  const req = JSON.parse(line);
  let text = "Balasan mock.";
  if (req.cmd === "fetch_reply") text = "Balasan jemputan mock.";
  else if (req.prompt?.includes("penutup Review")) text = "Vonis mock. Revisi: 1. perbaiki.";
  else if (req.prompt?.includes("Kamu adalah Demiurge")) text = "Temuan mock. @Albedo mohon vonis.";
  else if (req.prompt?.includes("Kamu adalah Albedo")) text = "Tanggapan Albedo mock.";
  console.log(JSON.stringify({ id: req.id, type: "result", status: "ok", text, threadUrl: "https://muse.ai/thread/mock-utas-1" }));
}
`);
chmodSync(mock, 0o755);

const port = 18787;
const env = { ...process.env, PORT: String(port), NAZARICK_WEB_PASSWORD: "uji", NAZARICK_WEB_DATA: dir, NAZARICK_PROTOCOL_BRIDGE: mock };
const srv = spawn("node", ["web/server.mjs"], { env, stdio: "ignore" });
const base = `http://localhost:${port}`;
const assert = (c, m) => { if (!c) { srv.kill(); console.error("GAGAL:", m); process.exit(1); } };
try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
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
  // Cookie mock -> balasan lewat jembatan; cookie tidak bocor ke snapshot.
  await invoke("import_account_cookies", { uuid: "web-demiurge", rawCookies: "sesi=mock-rahasia" });
  await invoke("import_account_cookies", { uuid: "web-albedo", rawCookies: "sesi=mock-rahasia-2" });
  await invoke("update_group_workflow", { workflowMode: "review" });
  await invoke("send_group_message", { groupId: "dewan-nazarick", content: "@Demiurge periksa bahan ini" });
  const done = await waitFor((m) =>
    m.some((x) => x.senderName === "Demiurge" && x.content.includes("Temuan mock")) &&
    m.at(-1).senderName === "Albedo" && m.at(-1).content.includes("Vonis mock"),
    "rantai Review: pemeriksa -> mention -> Albedo menutup vonis");
  assert(!JSON.stringify(done).includes("mock-rahasia"), "cookie anggota tidak bocor ke snapshot");
  console.log("test-web-app: semua lolos");
} finally { srv.kill(); }
