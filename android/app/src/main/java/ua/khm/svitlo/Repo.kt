package ua.khm.svitlo

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

object Repo {
    const val DATA_URL = "https://raw.githubusercontent.com/valenitin/khm-svitlo-widget/main/data.json"

    /** Синхронне завантаження — викликати лише з фонового потоку. */
    fun download(): String {
        // Параметр змінюється щохвилини, щоб не отримувати старий файл із кешу CDN.
        val url = URL("$DATA_URL?t=${System.currentTimeMillis() / 60_000}")
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 15_000
            conn.readTimeout = 15_000
            conn.useCaches = false
            conn.setRequestProperty("Cache-Control", "no-cache")
            val code = conn.responseCode
            if (code != 200) throw IOException("HTTP $code")
            return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }
}
