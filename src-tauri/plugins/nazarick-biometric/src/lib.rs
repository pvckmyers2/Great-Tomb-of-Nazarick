// Plugin biometrik Nazarick — panen v3 butir 4.
// Jembatan tipis ke BiometricPrompt Android (sama seperti v3: BIOMETRIC_WEAK,
// judul "Nazarick", subjudul "Buka kunci dengan biometrik", tombol negatif
// "Pakai PIN"). Frontend tidak memanggil plugin ini langsung; perintah Rust
// `biometric_is_available` / `biometric_authenticate` di lib.rs yang memanggilnya.
#[cfg(mobile)]
use serde::Deserialize;
#[cfg(mobile)]
use tauri::{
  plugin::{Builder, PluginHandle, TauriPlugin},
  AppHandle, Manager, Runtime,
};

#[cfg(mobile)]
pub struct MobileBiometricBridge<R: Runtime>(pub PluginHandle<R>);

#[cfg(mobile)]
pub fn init<R: Runtime>() -> TauriPlugin<R> {
  Builder::new("nazarick-biometric")
    .setup(|app, api| {
      #[cfg(target_os = "android")]
      {
        let handle =
          api.register_android_plugin("com.pvckmyers2.nazarick.biometric", "BiometricPlugin")?;
        app.manage(MobileBiometricBridge(handle));
      }
      Ok(())
    })
    .build()
}

#[cfg(mobile)]
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BiometricAvailableResponse {
  available: bool,
}

#[cfg(mobile)]
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BiometricAuthenticateResponse {
  authenticated: bool,
}

#[cfg(mobile)]
pub async fn is_available(app: &AppHandle) -> Result<bool, String> {
  let Some(bridge) = app.try_state::<MobileBiometricBridge<tauri::Wry>>() else {
    return Ok(false);
  };
  let resp: BiometricAvailableResponse = bridge
    .0
    .run_mobile_plugin_async("isAvailable", serde_json::json!({}))
    .await
    .map_err(|e| e.to_string())?;
  Ok(resp.available)
}

#[cfg(mobile)]
pub async fn authenticate(app: &AppHandle) -> Result<bool, String> {
  let Some(bridge) = app.try_state::<MobileBiometricBridge<tauri::Wry>>() else {
    return Ok(false);
  };
  let resp: BiometricAuthenticateResponse = bridge
    .0
    .run_mobile_plugin_async("authenticate", serde_json::json!({}))
    .await
    .map_err(|e| e.to_string())?;
  Ok(resp.authenticated)
}
