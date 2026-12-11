package ua.khm.svitlo

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.Toast

/**
 * Вибір підчерги. Відкривається при додаванні віджета, з меню «Налаштування» віджета
 * та з іконки застосунку. Підчерга одна на всі віджети.
 */
class ConfigActivity : Activity() {

    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            ?: AppWidgetManager.INVALID_APPWIDGET_ID
        // Якщо користувач натисне «Назад» — віджет не додається.
        setResult(RESULT_CANCELED, resultIntent())

        setContentView(R.layout.activity_config)
        val prefs = Prefs(this)
        val group = findViewById<RadioGroup>(R.id.queues)
        DataParser.QUEUES.forEach { q ->
            val rb = RadioButton(this).apply {
                id = View.generateViewId()
                text = "Підчерга $q"
                tag = q
                textSize = 18f
            }
            group.addView(rb)
            if (q == prefs.queue) group.check(rb.id)
        }

        findViewById<Button>(R.id.save).setOnClickListener {
            val chosen = group.findViewById<RadioButton>(group.checkedRadioButtonId)?.tag as String?
            if (chosen == null) {
                Toast.makeText(this, "Оберіть підчергу", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            prefs.queue = chosen
            SvitloWidget.updateAll(this)
            FetchWorker.schedulePeriodic(this)
            FetchWorker.refreshNow(this)
            setResult(RESULT_OK, resultIntent())
            finish()
        }
    }

    private fun resultIntent() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
}
