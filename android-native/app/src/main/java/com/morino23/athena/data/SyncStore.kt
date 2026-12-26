package com.morino23.athena.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Remembers the last desktop address used by the manual pull sync. The token
 * is stored encrypted with an Android Keystore AES-GCM key; a legacy plaintext
 * value (from older installs) is read once and migrated on the next write.
 */
class SyncStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences("athena_sync", Context.MODE_PRIVATE)

    var baseUrl: String?
        get() = prefs.getString(KEY_URL, null)
        set(value) {
            prefs.edit().apply {
                if (value.isNullOrBlank()) remove(KEY_URL) else putString(KEY_URL, value)
            }.apply()
        }

    var token: String?
        get() {
            val encrypted = prefs.getString(KEY_TOKEN_ENC, null)
            if (!encrypted.isNullOrBlank()) return decrypt(encrypted)
            return prefs.getString(KEY_TOKEN, null)?.takeIf { it.isNotBlank() }
        }
        set(value) {
            prefs.edit().apply {
                if (value.isNullOrBlank()) {
                    remove(KEY_TOKEN)
                    remove(KEY_TOKEN_ENC)
                } else {
                    val encrypted = encrypt(value)
                    if (encrypted != null) {
                        putString(KEY_TOKEN_ENC, encrypted)
                        remove(KEY_TOKEN)
                    } else {
                        // Keystore unavailable: last-resort functional fallback.
                        putString(KEY_TOKEN, value)
                        remove(KEY_TOKEN_ENC)
                    }
                }
            }.apply()
        }

    private fun secretKey(): SecretKey? = runCatching {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
        existing?.secretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE).apply {
            init(
                KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build()
            )
        }.generateKey()
    }.getOrNull()

    private fun encrypt(plain: String): String? = runCatching {
        val key = secretKey() ?: return null
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val iv = cipher.iv
        val payload = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        Base64.encodeToString(iv + payload, Base64.NO_WRAP)
    }.getOrNull()

    private fun decrypt(encoded: String): String? = runCatching {
        val key = secretKey() ?: return null
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        if (bytes.size <= GCM_IV_BYTES) return null
        val iv = bytes.copyOfRange(0, GCM_IV_BYTES)
        val payload = bytes.copyOfRange(GCM_IV_BYTES, bytes.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
        String(cipher.doFinal(payload), Charsets.UTF_8)
    }.getOrNull()

    private companion object {
        const val KEY_URL = "base_url"
        const val KEY_TOKEN = "token"
        const val KEY_TOKEN_ENC = "token_enc"
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val KEY_ALIAS = "athena_sync_token"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val GCM_IV_BYTES = 12
    }
}
