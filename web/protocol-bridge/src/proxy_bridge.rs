// Server tidak memakai proxy per akun (web belum punya konfigurasi proxy);
// sambungan TCP langsung. Bila proxy diberikan, gagal terlihat jujur —
// jangan diam-diam mengabaikannya.
use std::time::Duration;
use tokio::net::TcpStream;

pub async fn connect_proxied_tcp(
  proxy_url: Option<&url::Url>,
  target_host: &str,
  target_port: u16,
) -> Result<TcpStream, String> {
  if proxy_url.is_some() {
    return Err("Proxy per akun belum didukung jembatan protocol web".to_string());
  }
  let clean_host = target_host.trim_matches(['[', ']']);
  let addr = format!("{clean_host}:{target_port}");
  let stream = tokio::time::timeout(Duration::from_secs(12), TcpStream::connect(&addr))
    .await
    .map_err(|_| "Sambungan langsung ke gateway Muse kehabisan waktu".to_string())?
    .map_err(|e| format!("Sambungan langsung ke gateway Muse gagal: {e}"))?;
  let _ = stream.set_nodelay(true);
  Ok(stream)
}
