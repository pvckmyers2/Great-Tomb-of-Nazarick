// Uji Pulihkan file .maam di web Nazarick: envelope persis
// src-tauri/src/sync_bundle.rs (MAAM_SYNC v1, PBKDF2-HMAC-SHA256 120000,
// AES-256-GCM, payload accounts + accountCookies "provider:uuid").
// Passphrase benar -> akun masuk/aktif; salah -> ditolak tanpa perubahan;
// pulihkan ulang tidak dobel; jalur JSON nazarick-backup tetap jalan.
// Cookie/passphrase contoh tidak boleh bocor ke snapshot.
import { spawn } from "node:child_process";
import { createCipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "naz-maam-"));
const port = 18789;
const env = { ...process.env, PORT: String(port), NAZARICK_WEB_PASSWORD: "uji", NAZARICK_WEB_DATA: dir };
delete env.SUPABASE_URL; delete env.SUPABASE_SERVICE_ROLE_KEY; delete env.NAZARICK_STATE_KEY;
const srv = spawn("node", ["web/server.mjs"], { env, stdio: "ignore" });
const base = `http://localhost:${port}`;
const assert = (c, m) => { if (!c) { srv.kill(); console.error("GAGAL:", m); process.exit(1); } };

function encryptMaam(payload, passphrase) {
  const salt = randomBytes(16), nonce = randomBytes(12);
  const key = pbkdf2Sync(passphrase, salt, 120000, 32, "sha256");
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final(), cipher.getAuthTag()]);
  return JSON.stringify({
    magic: "MAAM_SYNC", version: 1, kdf: "pbkdf2-sha256", iterations: 120000,
    cipher: "aes-256-gcm", saltB64: salt.toString("base64"), nonceB64: nonce.toString("base64"),
    ciphertextB64: ct.toString("base64"), createdAtMs: Date.now(),
    sourcePlatform: "android", accountCount: payload.accounts.length,
  });
}
const cookie = (value) => [{ name: "sesi", value, domain: ".muse.ai", path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAgeSecs: 86400 }];
const payload = {
  schemaVersion: 1, exportedAtMs: Date.now(), sourcePlatform: "android",
  accounts: [
    { providerId: "muse", uuid: "uuid-titus", alias: "Titus Annaeus Secundus", createdAtMs: 1, proxyUrl: null },
    { providerId: "muse", uuid: "uuid-baru", alias: "Akun Baru Uji", createdAtMs: 1, proxyUrl: null },
    { providerId: "muse", uuid: "uuid-cz", alias: "CZ", createdAtMs: 1, proxyUrl: null },
  ],
  accountCookies: {
    "muse:uuid-titus": cookie("rahasia-titus"),
    "muse:uuid-baru": cookie("rahasia-baru"),
  },
  groupChats: [], externalAgents: [], cueDirectChats: [], customProviders: [], promptTemplates: [], notes: [],
};
const maam = encryptMaam(payload, "pass-uji-1234");

try {
  for (let i = 0; i < 50; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  assert((await fetch(base + "/api/restore", { method: "POST", body: "{}" })).status === 401, "restore tanpa login harus 401");
  const login = await fetch(base + "/login", { method: "POST", body: new URLSearchParams({ password: "uji" }), redirect: "manual" });
  const sess = login.headers.get("set-cookie")?.split(";")[0];
  assert(sess, "login memberi cookie sesi");
  const restore = async (body) => {
    const res = await fetch(base + "/api/restore", { method: "POST", headers: { cookie: sess, "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, out: await res.json() };
  };
  const snap = async () => (await (await fetch(base + "/api/invoke", { method: "POST", headers: { cookie: sess, "content-type": "application/json" }, body: JSON.stringify({ cmd: "get_manager_state", args: {} }) })).json()).result;

  const shim = readFileSync("web/tauri-core-shim.ts", "utf8");
  assert(shim.includes("Tempel isi cadangan terenkripsi (.maam) di sini") && shim.includes("Copy encrypted data")
    && shim.includes("Pulihkan dari teks") && shim.includes("Pilih file"), "UI Pulihkan punya kotak tempel teks + pilih file");

  // Jalur tempel teks: isi .maam hasil Copy encrypted data ditempel apa
  // adanya (boleh ada spasi/baris ekstra di tepi) + passphrase.
  const wrong = await restore({ format: "maam", content: "\n  " + maam + "\n", passphrase: "salah-total" });
  assert(wrong.status === 400 && !wrong.out.ok && /passphrase/i.test(wrong.out.error), "passphrase salah ditolak dengan pesan jelas");
  let s = await snap();
  assert(s.accounts.length === 10 && s.accounts.every(a => a.authState !== "authenticated"), "passphrase salah tidak mengubah state");

  const ok = await restore({ format: "maam", content: "\n  " + maam + "\n", passphrase: "pass-uji-1234" });
  assert(ok.out.ok && ok.out.result.masuk === 2 && ok.out.result.dilewati === 0 && ok.out.result.perluLogin === 1,
    `pulihkan .maam: 2 masuk, 0 dilewati, 1 perlu login (dapat ${JSON.stringify(ok.out.result)})`);
  s = await snap();
  const titus = s.accounts.find(a => a.alias === "Titus Annaeus Secundus");
  const baru = s.accounts.find(a => a.alias === "Akun Baru Uji");
  assert(titus?.authState === "authenticated", "Titus aktif setelah pulihkan .maam");
  assert(baru?.authState === "authenticated" && s.accounts.length === 11, "akun baru dibuat dan aktif");
  assert(!JSON.stringify(s).includes("rahasia-titus") && !JSON.stringify(s).includes("pass-uji-1234"), "cookie/passphrase tidak bocor ke snapshot");

  const again = await restore({ format: "maam", content: maam, passphrase: "pass-uji-1234" });
  assert(again.out.result.masuk === 0 && again.out.result.dilewati === 2 && again.out.result.perluLogin === 1, "pulihkan ulang tidak dobel");
  s = await snap();
  assert(s.accounts.length === 11, "tidak ada akun dobel setelah pulihkan ulang");

  const json = await restore({ app: "nazarick-backup", version: 1, exportedAt: Date.now(), accounts: [
    { name: "Demiurge", email: "", proxyUrl: "", hasMetaCookies: true,
      cookies: [{ name: "sesi", value: "rahasia-demiurge", domain: ".muse.ai", hostOnly: false, path: "/", secure: true, httpOnly: true, expirationDate: Math.floor(Date.now() / 1000) + 86400 }] },
  ] });
  assert(json.out.ok && json.out.result.masuk === 1, "jalur JSON nazarick-backup tetap jalan");
  s = await snap();
  assert(s.accounts.find(a => a.alias === "Demiurge")?.authState === "authenticated", "Demiurge aktif lewat jalur JSON");

  console.log("OK test-pulihkan-maam: passphrase benar/salah, tanpa perubahan saat salah, tidak dobel, JSON lama jalan, tidak bocor.");
} finally { srv.kill(); }
