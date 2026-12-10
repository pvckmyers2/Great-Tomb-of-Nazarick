// Uji Cadangan & Pulihkan JSON Android: menu + perintah terdaftar, dan
// file format ekspor Android (nazarick-backup v1) diterima parser web,
// lalu ekspor web round-trip format yang sama. Tanpa cookie asli.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let srvRef = null;
const assert = (c, m) => { if (!c) { console.error("GAGAL:", m); srvRef?.kill(); process.exit(1); } };
const main = readFileSync("src/main.ts", "utf8");
const lib = readFileSync("src-tauri/src/lib.rs", "utf8");
const mgr = readFileSync("src-tauri/src/session_manager.rs", "utf8");
assert(main.includes("Cadangan &amp; Pulihkan") && main.includes("nazarick-backup-open-btn"), "menu Cadangan & Pulihkan di halaman Saya");
assert(main.includes("nazarick-backup-btn") && main.includes("nazarick-restore-btn"), "tombol Cadangan dan Pulihkan");
assert(main.includes("berisi cookie login"), "peringatan file berisi cookie login");
assert(lib.includes("export_nazarick_backup") && lib.includes("restore_nazarick_backup"), "perintah backend terdaftar");
assert(mgr.includes('"nazarick-backup"') && mgr.includes('"hasMetaCookies"') && mgr.includes("nazarick-cadangan.json"), "format ekspor Android sama dengan web");
assert(mgr.includes("save_file_to_downloads"), "ekspor Android simpan ke Downloads");

// File contoh persis bentuk ekspor Android (email kosong, cookie lengkap).
const exp = Math.floor(Date.now() / 1000) + 86400;
const androidBackup = {
  app: "nazarick-backup", version: 1, exportedAt: Date.now(),
  accounts: [
    { name: "Titus Annaeus Secundus", email: "", proxyUrl: "", hasMetaCookies: true,
      cookies: [{ name: "sesi", value: "mock-titus", domain: ".muse.ai", hostOnly: false, path: "/", secure: true, httpOnly: true, sameSite: "lax", expirationDate: exp }] },
    { name: "CZ", email: "", proxyUrl: "", hasMetaCookies: false, cookies: [] },
  ],
};

const dir = mkdtempSync(join(tmpdir(), "naz-cadangan-"));
const port = 18791;
const srv = spawn("node", ["web/server.mjs"], {
  env: { ...process.env, PORT: String(port), NAZARICK_WEB_PASSWORD: "uji", NAZARICK_WEB_DATA: dir },
  stdio: "ignore",
});
srvRef = srv;
const base = `http://localhost:${port}`;
try {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + "/api/health")).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const login = await fetch(base + "/login", { method: "POST", body: new URLSearchParams({ password: "uji" }), redirect: "manual" });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert(cookie, "login web");
  const restore = (await (await fetch(base + "/api/restore", {
    method: "POST", headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(androidBackup),
  })).json()).result;
  assert(restore.masuk === 1 && restore.perluLogin === 1, `parser web menerima ekspor Android (masuk=${restore.masuk}, perluLogin=${restore.perluLogin})`);
  const again = (await (await fetch(base + "/api/restore", {
    method: "POST", headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(androidBackup),
  })).json()).result;
  assert(again.masuk === 0 && again.dilewati === 1, "pulihkan ulang tidak dobel");
  const webBackup = await (await fetch(base + "/api/backup", { headers: { cookie } })).json();
  assert(webBackup.app === "nazarick-backup" && webBackup.version === 1 && Array.isArray(webBackup.accounts), "ekspor web format sama");
  const titus = webBackup.accounts.find(a => a.name.includes("Titus"));
  assert(titus && titus.hasMetaCookies && titus.cookies[0].name === "sesi" && titus.cookies[0].domain === ".muse.ai", "round-trip cookie lengkap utuh");
  console.log("OK cadangan Android: menu, perintah, format diterima web, round-trip utuh");
} finally {
  srv.kill();
}
