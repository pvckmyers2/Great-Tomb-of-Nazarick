// Jembatan protocol Muse direct untuk web app Nazarick (sidecar server).
//
// protocol_muse.rs di-include APA ADANYA dari src-tauri (sumber kebenaran
// tunggal dengan app Android): subscribe {delta_stream:true} + tunggu ack,
// kirim utas terikat via /api/chats/stream chat_id, penjemput riwayat +
// diagnostik badan 200, saring event utas lain — semua perilaku terbukti
// itu tidak ditulis ulang di sini.
//
// Antarmuka: JSON per baris di stdin/stdout, dipanggil web/server.mjs.
//   masuk : {"id":1,"cmd":"send","cookie":"...","prompt":"...","boundThreadUrl":"https://muse.ai/thread/<id>"|null}
//           {"id":2,"cmd":"fetch_reply","cookie":"...","boundThreadUrl":"...","promptHint":"..."}
//           {"id":3,"cmd":"auth_check","cookie":"..."}
//           {"id":4,"cmd":"ping"}
//   keluar: {"id":1,"type":"progress","text":"..."}        (boleh banyak)
//           {"id":1,"type":"result","status":"ok","text":"...","threadUrl":"..."|null,"media":[...]}
//           {"id":1,"type":"result","status":"needs_auth"|"error"|"needs_approval","error":"alasan asli"}
// Cookie hanya lewat pipa stdin dari server; tidak pernah dicetak ke
// stdout/stderr/log oleh jembatan ini.
mod protocol_client;
mod providers;
mod proxy_bridge;
mod storage;

mod protocol_muse {
  include!("../../../src-tauri/src/protocol_muse.rs");
}

use protocol_client::ProtocolOutcome;
use serde_json::{json, Value};
use std::io::Write;
use tokio::io::{AsyncBufReadExt, BufReader};

fn emit(v: &Value) {
  let mut out = std::io::stdout().lock();
  let _ = writeln!(out, "{v}");
  let _ = out.flush();
}

async fn handle(req: Value) {
  let id = req.get("id").cloned().unwrap_or(Value::Null);
  let cmd = req.get("cmd").and_then(Value::as_str).unwrap_or("");
  let cookie = req.get("cookie").and_then(Value::as_str).unwrap_or("");
  match cmd {
    "ping" => emit(&json!({"id": id, "type": "result", "status": "ok", "text": "pong"})),
    "auth_check" => match protocol_muse::auth_check(None, cookie).await {
      ProtocolOutcome::Ok(_) => {
        emit(&json!({"id": id, "type": "result", "status": "ok", "text": "authenticated"}))
      }
      ProtocolOutcome::NeedsAuth(m) => {
        emit(&json!({"id": id, "type": "result", "status": "needs_auth", "error": m}))
      }
      ProtocolOutcome::FallbackWebView(m) => {
        emit(&json!({"id": id, "type": "result", "status": "error", "error": m}))
      }
      ProtocolOutcome::NeedsApproval { .. } => emit(
        &json!({"id": id, "type": "result", "status": "error", "error": "Pemeriksaan login meminta persetujuan tak terduga"}),
      ),
    },
    "send" => {
      let prompt = req.get("prompt").and_then(Value::as_str).unwrap_or("");
      let bound = req.get("boundThreadUrl").and_then(Value::as_str);
      let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<String>();
      let progress_id = id.clone();
      let progress = tokio::spawn(async move {
        while let Some(text) = rx.recv().await {
          emit(&json!({"id": progress_id, "type": "progress", "text": text}));
        }
      });
      let outcome = protocol_muse::send_and_stream_reply_with_auto_approve(
        None,
        cookie,
        prompt,
        &[],
        Some(tx),
        None,
        bound,
      )
      .await;
      let _ = progress.await;
      match outcome {
        ProtocolOutcome::Ok(reply) => emit(&json!({
          "id": id, "type": "result", "status": "ok",
          "text": reply.text, "threadUrl": reply.thread_url,
          "media": serde_json::to_value(&reply.media).unwrap_or(Value::Null),
        })),
        ProtocolOutcome::NeedsAuth(m) => {
          emit(&json!({"id": id, "type": "result", "status": "needs_auth", "error": m}))
        }
        ProtocolOutcome::FallbackWebView(m) => {
          emit(&json!({"id": id, "type": "result", "status": "error", "error": m}))
        }
        ProtocolOutcome::NeedsApproval { partial_text, approval, .. } => emit(&json!({
          "id": id, "type": "result", "status": "needs_approval",
          "text": partial_text,
          "error": format!("Menunggu persetujuan Salim-sama: {}", approval.summary),
        })),
      }
    }
    "fetch_reply" => {
      let bound = req.get("boundThreadUrl").and_then(Value::as_str).unwrap_or("");
      let hint = req.get("promptHint").and_then(Value::as_str).unwrap_or("");
      match protocol_muse::fetch_bound_thread_reply(None, cookie, bound, hint).await {
        Ok(text) => emit(&json!({"id": id, "type": "result", "status": "ok", "text": text})),
        Err(m) => emit(&json!({"id": id, "type": "result", "status": "error", "error": m})),
      }
    }
    other => emit(&json!({
      "id": id, "type": "result", "status": "error",
      "error": format!("Perintah jembatan protocol tidak dikenal: {other}"),
    })),
  }
}

#[tokio::main]
async fn main() {
  // Satu permintaan diproses tuntas sebelum berikutnya dibaca: antre satu
  // per satu di tingkat jembatan juga, sama seperti rantai grup.
  let stdin = tokio::io::stdin();
  let mut lines = BufReader::new(stdin).lines();
  while let Ok(Some(line)) = lines.next_line().await {
    let line = line.trim();
    if line.is_empty() {
      continue;
    }
    match serde_json::from_str::<Value>(line) {
      Ok(req) => handle(req).await,
      Err(_) => emit(&json!({
        "id": Value::Null, "type": "result", "status": "error",
        "error": "Permintaan jembatan protocol bukan JSON yang sah",
      })),
    }
  }
}
