package expo.modules.medianotificationlistener

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.BroadcastReceiver
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import androidx.core.content.ContextCompat

class MediaNotificationListenerService : NotificationListenerService() {
  private val handler = Handler(Looper.getMainLooper())
  private var observer: MediaSessions.Observer? = null
  private var receiverRegistered = false
  private val notificationPermissions = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = refreshInsight(context)
  }

  override fun onListenerConnected() {
    super.onListenerConnected()
    listener = this
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && !receiverRegistered) {
      val filters = IntentFilter(android.app.NotificationManager.ACTION_APP_BLOCK_STATE_CHANGED).apply {
        addAction(android.app.NotificationManager.ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED)
        addAction(android.app.NotificationManager.ACTION_NOTIFICATION_CHANNEL_GROUP_BLOCK_STATE_CHANGED)
      }
      ContextCompat.registerReceiver(this, notificationPermissions, filters, ContextCompat.RECEIVER_NOT_EXPORTED)
      receiverRegistered = true
    }
    updateMonitoring()
  }

  override fun onListenerDisconnected() {
    shutdown()
    super.onListenerDisconnected()
  }

  override fun onDestroy() {
    shutdown()
    super.onDestroy()
  }

  private fun shutdown() {
    if (listener !== this) return
    listener = null
    if (receiverRegistered) {
      unregisterReceiver(notificationPermissions)
      receiverRegistered = false
    }
    clearObserver()
  }

  private fun updateMonitoring() {
    if (listener !== this) return
    if (!InsightSettings.canWork(this)) {
      clearObserver()
      return
    }
    val activeObserver = observer ?: MediaSessions.Observer(this) { media ->
      InsightWork.schedule(applicationContext, media)
    }.also { observer = it }
    try {
      activeObserver.start()
    } catch (_: SecurityException) {
      clearObserver()
    } catch (_: IllegalStateException) {
      clearObserver()
    }
  }

  private fun clearObserver() {
    observer?.stop()
    observer = null
    InsightWork.schedule(applicationContext, null)
  }

  companion object {
    @Volatile private var listener: MediaNotificationListenerService? = null

    fun refreshInsight(context: Context) {
      val current = listener
      if (current != null) current.handler.post { current.updateMonitoring() }
      else if (!InsightSettings.canWork(context)) InsightWork.schedule(context.applicationContext, null)
    }
  }
}
