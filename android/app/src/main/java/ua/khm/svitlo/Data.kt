package ua.khm.svitlo

import org.json.JSONObject
import java.time.OffsetDateTime

/** Інтервал відключення у хвилинах від початку доби: [start, end). 24:00 = 1440. */
data class Interval(val start: Int, val end: Int) {
    override fun toString() = "${fmt(start)}–${fmt(end)}"

    companion object {
        fun fmt(min: Int) = "%02d:%02d".format(min / 60, min % 60)
        fun parseTime(s: String): Int {
            val (h, m) = s.split(":").map { it.toInt() }
            return h * 60 + m
        }
    }
}

data class DaySchedule(
    val date: String,
    val revision: String?,
    val complete: Boolean,
    /** null у значенні = підчерга невідома (неповний графік); порожній список = відключень немає. */
    val queues: Map<String, List<Interval>?>,
)

data class SvitloData(
    val ok: Boolean,
    val error: String?,
    val updated: OffsetDateTime?,
    val today: DaySchedule?,
    val tomorrow: DaySchedule?,
)

/** Розбір data.json, який генерує parser/src/update.js. */
object DataParser {
    val QUEUES = (1..6).flatMap { listOf("$it.1", "$it.2") }

    fun parse(json: String): SvitloData {
        val o = JSONObject(json)
        return SvitloData(
            ok = o.optBoolean("ok", false),
            error = o.stringOrNull("error"),
            updated = o.stringOrNull("updated")?.let { runCatching { OffsetDateTime.parse(it) }.getOrNull() },
            today = if (o.isNull("queues") || o.isNull("date")) null else day(o.getString("date"), o),
            tomorrow = o.optJSONObject("tomorrow")?.let { day(it.getString("date"), it) },
        )
    }

    private fun day(date: String, o: JSONObject): DaySchedule {
        val q = o.getJSONObject("queues")
        return DaySchedule(
            date = date,
            revision = o.stringOrNull("revision"),
            complete = o.optBoolean("complete", true),
            queues = QUEUES.associateWith { id ->
                if (!q.has(id) || q.isNull(id)) null
                else q.getJSONArray(id).let { arr ->
                    (0 until arr.length()).map { i ->
                        val pair = arr.getJSONArray(i)
                        Interval(Interval.parseTime(pair.getString(0)), Interval.parseTime(pair.getString(1)))
                    }
                }
            },
        )
    }

    private fun JSONObject.stringOrNull(key: String): String? = if (isNull(key)) null else optString(key)
}
