// Uji web app Nazarick: gerbang kata sandi, snapshot, antrean mention.
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = 18787;
const env = { ...process.env, PORT: String(port), NAZARICK_WEB_PASSWORD: "uji", NAZARICK_WEB_DATA: mkdtempSync(join(tmpdir(), "naz-web-")) };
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
  const snap = await invoke("get_manager_state");
  assert(snap.accounts.length === 10 && snap.groupChats[0].name === "Dewan Nazarick", "snapshot 10 anggota + grup");
  const after = await invoke("send_group_message", { groupId: "dewan-nazarick", content: "@Demiurge tes" });
  const last = after.groupChats[0].messages.at(-1);
  assert(last.senderName === "Demiurge" && last.status === "needs_auth", "mention satu anggota, gagal terlihat tanpa cookie");
  assert(!JSON.stringify(after).includes("uji"), "kata sandi tidak bocor ke snapshot");
  console.log("test-web-app: semua lolos");
} finally { srv.kill(); }
