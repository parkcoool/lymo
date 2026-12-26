package expo.modules.medianotificationlistener

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.FirebaseApp
import java.util.concurrent.TimeUnit

internal object InsightSettings {
  private const val PREFS = "lymo_media_insight"
  private const val CONSENT = "insightConsentV1"
  const val CHANNEL_ID = "lymo_insight"
  private const val NEGATIVE_INTERVAL = 30L
  @Volatile private var appVisible = false
  private var settingsWriteFailed = false

  data class Configuration(val enabled: Boolean, val frequency: String, val language: String, val revision: Long)

  fun configuration(context: Context): Configuration {
    val stored = prefs(context).all
    return Configuration(
      stored[CONSENT] == true,
      stored["notificationFrequency"] as? String ?: "normal",
      stored["language"] as? String ?: "ko",
      stored["settingsRevision"] as? Long ?: 0L
    )
  }

  fun storedFrequency(context: Context): String? =
    prefs(context).getString("notificationFrequency", null)

  @Synchronized
  fun apply(context: Context, enabled: Boolean, frequency: String, language: String) {
    val previous = configuration(context)
    val next = Configuration(enabled, frequency, language, previous.revision)
    if (next == previous && !settingsWriteFailed) return
    val persisted = prefs(context).edit().putBoolean(CONSENT, enabled).putString("notificationFrequency", frequency)
      .putString("language", language).putLong("settingsRevision", next.revision + 1).commit()
    settingsWriteFailed = !persisted
    if (!enabled || frequency == "never") {
      val manager = manager(context)
      manager.activeNotifications.filter { it.id == 1 && it.tag?.startsWith("insight:") == true }
        .forEach { manager.cancel(it.tag, it.id) }
    }
    MediaNotificationListenerService.refreshInsight(context)
    check(persisted) { "Could not save insight settings" }
  }

  @Synchronized
  fun <T> ifCurrent(context: Context, expected: Configuration, action: () -> T): T? =
    if (expected == configuration(context) && canWork(context, expected)) action() else null

  fun canWork(context: Context, configuration: Configuration = configuration(context)): Boolean =
    configuration.enabled && configuration.frequency != "never" && !appVisible &&
      MediaSessions.hasAccess(context) && canNotify(context)

  fun setAppVisible(context: Context, visible: Boolean) {
    appVisible = visible
    MediaNotificationListenerService.refreshInsight(context)
  }

  fun manager(context: Context): NotificationManager =
    requireNotNull(context.getSystemService(NotificationManager::class.java))

  fun createChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager(context).createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "음악 인사이트", NotificationManager.IMPORTANCE_LOW)
          .apply { description = "재생 중인 음악에 대한 인사이트 알림" }
      )
    }
  }

  fun canNotify(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return false
    return NotificationManagerCompat.from(context).areNotificationsEnabled() && !isChannelBlocked(context)
  }

  fun isChannelBlocked(context: Context): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
    manager(context).getNotificationChannel(CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE

  fun canSend(context: Context, media: CurrentMedia, configuration: Configuration): Boolean {
    if (media.manualOnly) return false
    val stored = prefs(context)
    val now = System.currentTimeMillis()
    val lastSent = stored.getLong("sentAt", 0)
    val interval = when (configuration.frequency) {
      "always" -> 0
      "normal" -> TimeUnit.HOURS.toMillis(1)
      "minimal" -> TimeUnit.HOURS.toMillis(3)
      else -> return false
    }
    if (media.fingerprint == stored.getString("sentTrack", null)) return false
    if (now >= lastSent && now - lastSent < interval) return false
    val lastMiss = stored.getLong("missAt", 0)
    return media.fingerprint != stored.getString("missTrack", null) ||
      configuration.language != stored.getString("missLanguage", null) ||
      now < lastMiss || now - lastMiss >= TimeUnit.MINUTES.toMillis(NEGATIVE_INTERVAL)
  }

  fun markSent(context: Context, media: CurrentMedia) {
    prefs(context).edit().putString("sentTrack", media.fingerprint)
      .putLong("sentAt", System.currentTimeMillis()).commit()
  }

  fun markUnavailable(context: Context, media: CurrentMedia, configuration: Configuration) {
    prefs(context).edit().putString("missTrack", media.fingerprint)
      .putString("missLanguage", configuration.language)
      .putLong("missAt", System.currentTimeMillis()).apply()
  }

  fun hasRequestedPermission(context: Context): Boolean = prefs(context).getBoolean("requestedPostPermission", false)

  fun markPermissionRequested(context: Context) {
    prefs(context).edit().putBoolean("requestedPostPermission", true).apply()
  }

  fun usesDemoEmulators(context: Context, app: FirebaseApp): Boolean =
    context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0 &&
      app.options.projectId.orEmpty().startsWith("demo-")

  fun emulatorHost(context: Context): String? = prefs(context).getString("debugEmulatorHost", null)

  fun setEmulatorHost(context: Context, host: String) {
    prefs(context).edit().putString("debugEmulatorHost", host).apply()
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
