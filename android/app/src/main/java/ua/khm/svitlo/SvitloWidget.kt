package ua.khm.svitlo

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import java.time.Duration
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter

class SvitloWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { manager.updateAppWidget(it, render(context, refreshing = false)) }
        // Лише KEEP-періодична робота: разовий запуск звідси може зациклити onUpdate через WorkManager.
        FetchWorker.schedulePeriodic(context)
    }

    override fun onEnabled(context: Context) {
        FetchWorker.schedulePeriodic(context)
        FetchWorker.refreshNow(context)
    }

    override fun onDisabled(context: Context) {
        FetchWorker.cancelPeriodic(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) {
            updateAll(context, refreshing = true)
            FetchWorker.refreshNow(context)
        }
    }

    companion object {
        const val ACTION_REFRESH = "ua.khm.svitlo.REFRESH"
        private const val STALE_HOURS = 3L
        private val HM = DateTimeFormatter.ofPattern("HH:mm")

        fun updateAll(context: Context, refreshing: Boolean = false) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, SvitloWidget::class.java))
            ids.forEach { manager.updateAppWidget(it, render(context, refreshing)) }
        }

        private fun render(context: Context, refreshing: Boolean): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget)
            val prefs = Prefs(context)
            val queue = prefs.queue
            val data = prefs.json?.let { runCatching { DataParser.parse(it) }.getOrNull() }

            views.setTextViewText(R.id.title, if (queue != null) "Підчерга $queue" else "Світло")
            views.setTextViewText(R.id.body, body(queue, data))
            views.setTextViewText(R.id.footer, footer(prefs, data, refreshing))

            val tap = Intent(context, SvitloWidget::class.java).setAction(ACTION_REFRESH)
            val pi = PendingIntent.getBroadcast(
                context, 0, tap, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.root, pi)
            return views
        }

        private fun body(queue: String?, data: SvitloData?): String {
            if (queue == null) return "Оберіть підчергу в застосунку «Світло Хм»"
            if (data == null) return "Немає даних. Торкніться, щоб оновити."
            val today = LocalDate.now().toString()
            val lines = mutableListOf<String>()
            val t = data.today
            if (t == null || t.date != today) {
                lines += "Графіка на сьогодні ще немає"
            } else {
                lines += "Сьогодні: " + intervals(t.queues[queue])
            }
            data.tomorrow?.takeIf { it.date > today }?.let {
                lines += "Завтра: " + intervals(it.queues[queue])
            }
            return lines.joinToString("\n")
        }

        private fun intervals(list: List<Interval>?): String = when {
            list == null -> "невідомо"
            list.isEmpty() -> "відключень немає"
            else -> list.joinToString(", ")
        }

        private fun footer(prefs: Prefs, data: SvitloData?, refreshing: Boolean): String {
            val parts = mutableListOf<String>()
            data?.today?.revision?.let { parts += "ред. $it" }
            data?.updated?.let { parts += "перевірено ${it.toLocalTime().format(HM)}" }
            val warn = when {
                refreshing -> "оновлюю…"
                prefs.fetchError != null -> "⚠ не вдалося оновити"
                data != null && !data.ok -> "⚠ сайт не розібрано, дані застаріли"
                data?.updated != null &&
                    Duration.between(data.updated, OffsetDateTime.now()).toHours() >= STALE_HOURS -> "⚠ дані застаріли"
                else -> null
            }
            return (parts.joinToString(" · ") + (warn?.let { "\n$it" } ?: "")).trim()
        }
    }
}
