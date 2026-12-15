import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// La versión y el versionCode nacen del package.json de la casa, igual que
// en el APK Capacitor: un release nativo no puede quedar desincronizado.
val packageJsonText = rootProject.file("../package.json").readText()
val versionName = Regex("\\\"version\\\"\\s*:\\s*\\\"([^\\\"]+)\\\"").find(packageJsonText)!!.groupValues[1]
val versionParts = versionName.split(".").map { it.toIntOrNull() ?: 0 }
val versionCode = (versionParts.getOrElse(0) { 0 } * 100000) +
    (versionParts.getOrElse(1) { 0 } * 1000) +
    (versionParts.getOrElse(2) { 0 } * 10)

android {
    namespace = "com.morino23.athena"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.morino23.athena"
        minSdk = 24
        targetSdk = 36
        versionCode = versionCode
        versionName = versionName
    }

    buildTypes {
        debug {
            // Convive con la app Capacitor mientras la migración no termina.
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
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
