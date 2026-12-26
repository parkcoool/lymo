package expo.modules.medianotificationlistener

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.functions.FirebaseFunctions
import com.google.firebase.functions.FirebaseFunctionsException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import java.net.URI
import java.util.concurrent.TimeUnit

internal object InsightWork {
  private const val NAME = "current-media-insight"
  const val TRACK = "track"
  const val REVISION = "revision"
  private var lastWorkName: String? = null
  private var hasScheduled = false

  @Synchronized
  fun schedule(context: Context, media: CurrentMedia?, reconnected: Boolean = false) {
    val settings = InsightSettings.configuration(context)
    val eligible = media?.takeIf { it.isPlaying && InsightSettings.canWork(context, settings) }
      ?.takeIf { InsightSettings.canSend(context, it, settings) }
    val key = eligible?.workIdentity
    val next = key?.let { "$NAME:$it:${settings.revision}" }
    // On a fresh connection let KEEP consult the durable queue. The previous
    // worker might have finished without delivery while we were detached.
    if (hasScheduled && next == lastWorkName && (!reconnected || next == null)) return
    val manager = WorkManager.getInstance(context)
    lastWorkName?.takeIf { it != next }?.let { manager.cancelUniqueWork(it) }
    if (next == null || key == null) {
      if (!hasScheduled) manager.cancelAllWorkByTag(NAME)
    } else {
      val request = OneTimeWorkRequestBuilder<InsightWorker>()
        .addTag(NAME)
        .setInputData(workDataOf(TRACK to key, REVISION to settings.revision))
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
        .build()
      manager.enqueueUniqueWork(next, ExistingWorkPolicy.KEEP, request)
    }
    lastWorkName = next
    hasScheduled = true
  }
}

class InsightWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  private val context get() = applicationContext

  companion object {
    private val TRACK_ID = Regex("^[A-Za-z0-9_-]{1,128}$")
    private val HTTPS_PROBE = Uri.parse("https://example.com/")
  }

  override suspend fun doWork(): Result {
    val configuration = InsightSettings.configuration(context)
    val media = eligibleMedia(configuration) ?: return Result.success()
    fun failed(): Result {
      // Rebinding can enqueue another job after a terminal failure. Apply
      // the same cooldown as a miss only while this task still owns the song.
      InsightSettings.ifCurrent(context, configuration) {
        if (eligibleMedia(configuration)?.sessionKey == media.sessionKey) {
          InsightSettings.markUnavailable(context, media, configuration)
        }
      }
      return Result.failure()
    }
    fun retry(): Result = if (runAttemptCount < 2) Result.retry() else failed()
    return try {
      withTimeout(90_000) {
        val app = FirebaseApp.getInstance()
        val auth = FirebaseAuth.getInstance(app)
        val functions = FirebaseFunctions.getInstance(app, "asia-northeast3")
        val demo = InsightSettings.usesDemoEmulators(context, app)
        if (demo) {
          val host = InsightSettings.emulatorHost(context) ?: return@withTimeout retry()
          functions.useEmulator(host, 5001)
        } else {
          FirebaseAppCheck.getInstance(app).getAppCheckToken(false).await()
        }
        val user = auth.currentUser ?: return@withTimeout retry()
        user.getIdToken(false).await()

        val supportsSources = browserIntent(HTTPS_PROBE).resolveActivity(context.packageManager) != null
        val request = InsightSettings.ifCurrent(context, configuration) {
          if (eligibleMedia(configuration)?.sessionKey != media.sessionKey || auth.currentUser?.uid != user.uid) {
            null
          } else {
            functions.getHttpsCallable("retrieveTrackNotiV2").withTimeout(60, TimeUnit.SECONDS)
              .call(mapOf(
                "title" to media.title, "artist" to media.artist,
                "durationInSeconds" to media.duration / 1000, "language" to configuration.language,
                "supportsSources" to supportsSources
              ))
          }
        } ?: return@withTimeout Result.success()
        val response = request.await().data as? Map<*, *> ?: return@withTimeout failed()
        if (response["success"] != true) return@withTimeout retry()
        val data = response["data"] as? Map<*, *>
        InsightSettings.ifCurrent(context, configuration) {
          if (eligibleMedia(configuration)?.sessionKey != media.sessionKey || auth.currentUser?.uid != user.uid) {
            return@ifCurrent
          }
          if (data == null) {
            InsightSettings.markUnavailable(context, media, configuration)
            return@ifCurrent
          }
          val trackId = (data["trackId"] as? String)?.takeIf(TRACK_ID::matches) ?: return@ifCurrent
          val message = (data["message"] as? String)?.takeIf { it.isNotBlank() } ?: return@ifCurrent
          val facts = (data["generation"] as? Map<*, *>)?.get("groundedFacts")
          val source = when (facts) {
            null -> null
            is List<*> -> if (facts.isEmpty()) null else sourceIntent(facts, message) ?: return@ifCurrent
            else -> return@ifCurrent
          }
          if (post(media, trackId, message, source, configuration)) InsightSettings.markSent(context, media)
        }
        Result.success()
      }
    } catch (_: TimeoutCancellationException) {
      retry()
    } catch (error: CancellationException) {
      throw error
    } catch (error: FirebaseFunctionsException) {
      when (error.code) {
        FirebaseFunctionsException.Code.DEADLINE_EXCEEDED,
        FirebaseFunctionsException.Code.ABORTED,
        FirebaseFunctionsException.Code.INTERNAL,
        FirebaseFunctionsException.Code.UNAVAILABLE -> retry()
        else -> failed()
      }
    } catch (_: Exception) {
      retry()
    }
  }

  private fun eligibleMedia(configuration: InsightSettings.Configuration): CurrentMedia? {
    if (isStopped || configuration.revision != inputData.getLong(InsightWork.REVISION, -1) ||
      configuration != InsightSettings.configuration(context) || !InsightSettings.canWork(context, configuration)
    ) return null
    val media = MediaSessions.active(context) ?: return null
    return media.takeIf { it.isPlaying && it.workIdentity == inputData.getString(InsightWork.TRACK) &&
      InsightSettings.canSend(context, it, configuration) }
  }

  private fun browserIntent(uri: Uri) = Intent(Intent.ACTION_VIEW, uri)
    .addCategory(Intent.CATEGORY_BROWSABLE)
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

  private fun sourceIntent(facts: List<*>, message: String): Intent? {
    val fact = facts.singleOrNull() as? Map<*, *> ?: return null
    if (fact["claim"] != message) return null
    val sources = fact["sources"] as? List<*> ?: return null
    val source = sources.firstOrNull() as? Map<*, *> ?: return null
    val url = source["url"] as? String ?: return null
    val uri = runCatching { URI(url) }.getOrNull() ?: return null
    if (!uri.scheme.equals("https", ignoreCase = true) || uri.host.isNullOrBlank() || uri.userInfo != null) return null
    return browserIntent(Uri.parse(uri.toASCIIString())).takeIf { it.resolveActivity(context.packageManager) != null }
  }

  private fun post(
    media: CurrentMedia, trackId: String, message: String, source: Intent?,
    configuration: InsightSettings.Configuration
  ): Boolean {
    InsightSettings.createChannel(context)
    val link = Uri.Builder().scheme("lymoapp").authority("player")
      .appendQueryParameter("source", "notification").appendQueryParameter("trackId", trackId).build()
    val intent = Intent(Intent.ACTION_VIEW, link).setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    val pending = PendingIntent.getActivity(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val notification = NotificationCompat.Builder(context, InsightSettings.CHANNEL_ID)
      .setSmallIcon(R.drawable.notification_icon)
      .setContentTitle(media.title)
      .setContentText(message)
      .setStyle(NotificationCompat.BigTextStyle().bigText(message))
      .setContentIntent(pending)
      .setAutoCancel(true)
      .apply {
        if (source != null) {
          val sourcePending = PendingIntent.getActivity(context, 0, source, PendingIntent.FLAG_IMMUTABLE)
          addAction(android.R.drawable.ic_menu_view, "출처", sourcePending)
        }
      }
      .build()
    if (eligibleMedia(configuration)?.sessionKey != media.sessionKey) return false
    InsightSettings.manager(context).notify("insight:$trackId", 1, notification)
    return true
  }
}
