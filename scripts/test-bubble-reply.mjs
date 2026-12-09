// Uji prioritas penargetan balasan bubble (disetujui Salim-sama 22:11 WIB):
// 1 balasan bubble tertentu, 2 @nama tegas, 3 Semua anggota.
// Fungsi diambil langsung dari src/main.ts agar yang diuji kode aslinya.
import { readFileSync } from "node:fs";
import assert from "node:assert";

const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
const slice = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert(a >= 0 && b > a, `penanda tidak ditemukan: ${from}`);
  return src.slice(a, b);
};
const code = slice("function nazTargetPriority(", "function formatComposerHintText(")
  .replace(/replyMsgId: string \| null/g, "replyMsgId")
  .replace(/hasMention: boolean/g, "hasMention")
  .replace(/isAll: boolean/g, "isAll")
  .replace(/\): "bubble" \| "mention" \| "all" \{/g, ") {")
  .replace(/replyName: string \| null/g, "replyName")
  .replace(/modeLabel: string/g, "modeLabel")
  .replace(/\): string \| null \{/g, ") {");
const { nazTargetPriority, nazBubbleReplyHint } =
  new Function(`${code}; return { nazTargetPriority, nazBubbleReplyHint };`)();

// Bubble menang atas @nama tegas.
assert.equal(nazTargetPriority("msg-albedo", true, false), "bubble");
// Bubble menang atas Semua anggota.
assert.equal(nazTargetPriority("msg-albedo", true, true), "bubble");
assert.equal(nazTargetPriority("msg-albedo", false, false), "bubble");
// Tanpa bubble: @nama tegas menang atas Semua anggota.
assert.equal(nazTargetPriority(null, true, false), "mention");
// Tanpa bubble dan tanpa nama: Semua anggota.
assert.equal(nazTargetPriority(null, true, true), "all");
assert.equal(nazTargetPriority(null, false, false), "all");

// Tujuan balasan bubble tampil sebelum kirim.
assert.equal(
  nazBubbleReplyHint("Albedo", "Diskusi Bebas"),
  "Tujuan: membalas bubble @Albedo · Mode: Diskusi Bebas");
assert.equal(nazBubbleReplyHint(null, "Paralel"), null);

// Tombol Balas + banner + pengiriman replyToMsgId ada di UI.
assert(src.includes('data-naz-reply-msg-id'), "tombol Balas hilang");
assert(src.includes("naz-reply-banner"), "banner tujuan balasan hilang");
assert(src.includes("replyToMsgId:"), "replyToMsgId tidak dikirim");


// Chip mention/Otomatis dan tombol Semua anggota dihilangkan; target
// implisit dari mention (paket bug Albedo 2026-12-10 02:35 WIB).
assert(!src.includes("data-group-target-provider"), "chip mention masih ada");
assert(!src.includes("data-group-target-auto"), "chip Otomatis masih ada");
assert(!src.includes("data-group-target-cat"), "chip kategori masih ada");
assert(!src.includes('data-group-target="all"'), "tombol Semua anggota masih ada");
assert(!src.includes("groupAllMembersOff"), "toggle Semua anggota masih ada");
assert(src.includes('id="group-mention-menu"'), "menu mention @ hilang");
assert(src.includes("@nama untuk memanggil anggota tertentu"), "hint target implisit hilang");

console.log("test-bubble-reply: semua lolos");
