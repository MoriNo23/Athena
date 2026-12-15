import java.security.MessageDigest
import java.util.Base64
import java.util.HexFormat
import java.util.Properties
import org.gradle.api.GradleException
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// La versión y el versionCode nacen del package.json de la casa, igual que
// en el APK Capacitor: un release nativo no puede quedar desincronizado.
val packageJsonText = rootProject.file("../package.json").readText()
val appVersionName = Regex("\\\"version\\\"\\s*:\\s*\\\"([^\\\"]+)\\\"").find(packageJsonText)!!.groupValues[1]
val versionParts = appVersionName.split(".").map { it.toIntOrNull() ?: 0 }
val appVersionCode = (versionParts.getOrElse(0) { 0 } * 100000) +
    (versionParts.getOrElse(1) { 0 } * 1000) +
    (versionParts.getOrElse(2) { 0 } * 10)

// Release signing comes from CI secrets (or a local ignored keystore props
// file). The same key as the Capacitor app is required so an in-place upgrade
// keeps the data directory and installed identity.
val expectedFingerprint = "ef03f1d7a1f643eb156106f30b01864672d523191378eb04d6f2dcb420493ce4"
val keystoreBase64 = System.getenv("ANDROID_KEYSTORE_BASE64") ?: ""
val keystorePathEnv = System.getenv("ANDROID_KEYSTORE_PATH") ?: ""
val storePassEnv = System.getenv("ANDROID_STORE_PASSWORD") ?: ""
val keyAliasEnv = System.getenv("ANDROID_KEY_ALIAS") ?: ""
val keyPassEnv = System.getenv("ANDROID_KEY_PASSWORD") ?: ""

var releaseKeystore: File? = null
var releaseStorePass = storePassEnv
var releaseKeyAlias = keyAliasEnv
var releaseKeyPass = keyPassEnv
var signingProblem: String? = null

if (keystoreBase64.isNotBlank()) {
    val signingDir = layout.buildDirectory.dir("signing").get().asFile.apply { mkdirs() }
    val candidate = File(signingDir, "athena.keystore")
    val clean = keystoreBase64.replace(Regex("\\s+"), "")
    val bad = Regex("[^A-Za-z0-9+/=]").find(clean)
    if (bad != null) {
        signingProblem = "ANDROID_KEYSTORE_BASE64 has a non-base64 character at position ${bad.range.first}"
    } else {
        runCatching {
            val bytes = Base64.getDecoder().decode(clean)
            candidate.writeBytes(bytes)
            val fingerprint = HexFormat.of().formatHex(
                MessageDigest.getInstance("SHA-256").digest(bytes)
            )
            if (fingerprint != expectedFingerprint) {
                signingProblem = "the keystore secret is not Athena's (got ${fingerprint.take(16)}…)"
                candidate.delete()
            } else {
                releaseKeystore = candidate
            }
        }.onFailure { error ->
            signingProblem = "invalid ANDROID_KEYSTORE_BASE64 (${error.javaClass.simpleName})"
            candidate.delete()
        }
    }
} else if (keystorePathEnv.isNotBlank()) {
    val candidate = file(keystorePathEnv.trim())
    if (candidate.exists()) releaseKeystore = candidate
}

var releaseSigningReady = releaseKeystore != null &&
    releaseStorePass.isNotBlank() && releaseKeyAlias.isNotBlank() && releaseKeyPass.isNotBlank()

if (!releaseSigningReady) {
    val propsFile = rootProject.file("keystore/athena.properties")
    if (propsFile.exists()) {
        runCatching {
            val props = Properties().apply { propsFile.inputStream().use { load(it) } }
            val candidate = props.getProperty("storeFile")?.let { rootProject.file(it) }
            if (candidate != null && candidate.exists()) {
                releaseKeystore = candidate
                releaseStorePass = props.getProperty("storePassword").orEmpty()
                releaseKeyAlias = props.getProperty("keyAlias").orEmpty()
                releaseKeyPass = props.getProperty("keyPassword").orEmpty()
                releaseSigningReady = releaseStorePass.isNotBlank() &&
                    releaseKeyAlias.isNotBlank() && releaseKeyPass.isNotBlank()
            }
        }
    }
}

if (signingProblem != null && !releaseSigningReady) {
    throw GradleException(
        "Release signing: $signingProblem. Recreate ANDROID_KEYSTORE_BASE64 without whitespace."
    )
}

android {
    namespace = "com.morino23.athena"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.morino23.athena"
        minSdk = 24
        targetSdk = 36
        versionCode = appVersionCode
        versionName = appVersionName
    }

    signingConfigs {
        if (releaseSigningReady) {
            create("release") {
                storeFile = releaseKeystore
                storePassword = releaseStorePass
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPass
            }
        }
    }

    buildTypes {
        debug {
            // Keeps the debug variant side by side with the Capacitor app
            // until the old package is retired.
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            if (releaseSigningReady) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.10.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jsoup:jsoup:1.18.1")
    implementation("com.google.mlkit:text-recognition:16.0.1")

    debugImplementation("androidx.compose.ui:ui-tooling")
    testImplementation("junit:junit:4.13.2")
}
