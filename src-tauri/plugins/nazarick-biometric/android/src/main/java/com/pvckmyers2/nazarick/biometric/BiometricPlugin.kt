package com.pvckmyers2.nazarick.biometric

import android.app.Activity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

/**
 * Biometrik Nazarick — panen v3 butir 4.
 * Sama seperti v3 (MainActivity Tahap 0): BIOMETRIC_WEAK, judul "Nazarick",
 * subjudul "Buka kunci dengan biometrik", tombol negatif "Pakai PIN".
 * Gagal/batal -> authenticated=false, frontend jatuh kembali ke PIN.
 */
@TauriPlugin
class BiometricPlugin(private val activity: Activity) : Plugin(activity) {

    @Command
    fun isAvailable(invoke: Invoke) {
        try {
            val manager = BiometricManager.from(activity)
            val result = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK)
            val ret = JSObject().apply {
                put("available", result == BiometricManager.BIOMETRIC_SUCCESS)
            }
            invoke.resolve(ret)
        } catch (t: Throwable) {
            invoke.reject(t.message ?: "Biometrik tidak tersedia")
        }
    }

    @Command
    fun authenticate(invoke: Invoke) {
        val fragmentActivity = activity as? FragmentActivity
        if (fragmentActivity == null) {
            invoke.reject("Biometrik tidak tersedia di activity ini")
            return
        }
        activity.runOnUiThread {
            try {
                val executor = ContextCompat.getMainExecutor(activity)
                val prompt = BiometricPrompt(
                    fragmentActivity,
                    executor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(
                            result: BiometricPrompt.AuthenticationResult
                        ) {
                            val ret = JSObject().apply { put("authenticated", true) }
                            invoke.resolve(ret)
                        }

                        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                            // Termasuk tombol "Pakai PIN" dan batal oleh pengguna:
                            // bukan galat fatal, frontend kembali ke PIN.
                            val ret = JSObject().apply { put("authenticated", false) }
                            invoke.resolve(ret)
                        }

                        override fun onAuthenticationFailed() {
                            // Biometrik tidak cocok; prompt tetap terbuka supaya
                            // pengguna bisa mencoba lagi atau menekan "Pakai PIN".
                        }
                    }
                )
                val info = BiometricPrompt.PromptInfo.Builder()
                    .setTitle("Nazarick")
                    .setSubtitle("Buka kunci dengan biometrik")
                    .setNegativeButtonText("Pakai PIN")
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK)
                    .build()
                prompt.authenticate(info)
            } catch (t: Throwable) {
                invoke.reject(t.message ?: "Biometrik gagal")
            }
        }
    }
}
