plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Ключ підпису приходить з GitHub Secrets (див. .github/workflows/build-apk.yml).
// Без нього — debug-ключ раннера, який щоразу інший: тоді нову версію не встановити поверх старої.
val signingKeystore: String? = System.getenv("SIGNING_KEYSTORE")

android {
    namespace = "ua.khm.svitlo"
    compileSdk = 35

    defaultConfig {
        applicationId = "ua.khm.svitlo"
        minSdk = 29
        targetSdk = 35
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "0.1.$versionCode"
    }

    signingConfigs {
        if (signingKeystore != null) {
            create("release") {
                storeFile = file(signingKeystore)
                storeType = "pkcs12"
                storePassword = System.getenv("SIGNING_PASSWORD")
                keyAlias = System.getenv("SIGNING_ALIAS") ?: "khm"
                keyPassword = System.getenv("SIGNING_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (signingKeystore != null) "release" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.work:work-runtime-ktx:2.9.1")
}
