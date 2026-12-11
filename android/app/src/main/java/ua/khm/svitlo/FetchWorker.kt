package ua.khm.svitlo

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

class FetchWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val prefs = Prefs(applicationContext)
        try {
            val text = Repo.download()
            DataParser.parse(text) // перевірка, що JSON валідний, перед збереженням
            prefs.json = text
            prefs.fetchedAt = System.currentTimeMillis()
            prefs.fetchError = null
        } catch (e: Exception) {
            prefs.fetchError = e.message ?: e.javaClass.simpleName
        }
        SvitloWidget.updateAll(applicationContext)
        Result.success()
    }

    companion object {
        private const val PERIODIC = "svitlo-periodic"
        private const val NOW = "svitlo-now"

        fun schedulePeriodic(context: Context) {
            val req = PeriodicWorkRequestBuilder<FetchWorker>(30, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, req)
        }

        /** Разове оновлення (тап по віджету). Без умови мережі — щоб одразу показати помилку, якщо офлайн. */
        fun refreshNow(context: Context) {
            val req = OneTimeWorkRequestBuilder<FetchWorker>().build()
            WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, req)
        }

        fun cancelPeriodic(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
        }
    }
}
