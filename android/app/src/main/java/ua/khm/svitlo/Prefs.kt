package ua.khm.svitlo

import android.content.Context

class Prefs(context: Context) {
    private val sp = context.applicationContext.getSharedPreferences("svitlo", Context.MODE_PRIVATE)

    /** Обрана підчерга, напр. "3.2". */
    var queue: String?
        get() = sp.getString("queue", null)
        set(v) = sp.edit().putString("queue", v).apply()

    /** Останній успішно завантажений data.json (сирий текст). */
    var json: String?
        get() = sp.getString("json", null)
        set(v) = sp.edit().putString("json", v).apply()

    /** Коли востаннє вдалося завантажити (epoch ms). */
    var fetchedAt: Long
        get() = sp.getLong("fetchedAt", 0L)
        set(v) = sp.edit().putLong("fetchedAt", v).apply()

    /** Помилка останньої спроби завантаження, null якщо вдалася. */
    var fetchError: String?
        get() = sp.getString("fetchError", null)
        set(v) = sp.edit().putString("fetchError", v).apply()
}
