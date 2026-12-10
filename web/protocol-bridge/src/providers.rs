// Stub minimal ProviderId (protocol_muse hanya memakai ::muse()).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProviderId(String);
impl ProviderId {
  pub fn muse() -> Self { Self("muse".to_string()) }
  pub fn as_str(&self) -> &str { &self.0 }
}
