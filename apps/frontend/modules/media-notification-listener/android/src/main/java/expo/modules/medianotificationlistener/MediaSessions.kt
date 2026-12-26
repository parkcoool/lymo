package expo.modules.medianotificationlistener

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import java.security.MessageDigest

internal object MediaSessions {
  private fun component(context: Context) =
    ComponentName(context, MediaNotificationListenerService::class.java)

  fun hasAccess(context: Context): Boolean {
    val component = component(context)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      return context.getSystemService(NotificationManager::class.java)
        ?.isNotificationListenerAccessGranted(component) == true
    }
    return Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      ?.split(':')
      ?.any { ComponentName.unflattenFromString(it) == component } == true
  }

  fun active(context: Context): CurrentMedia? {
    if (!hasAccess(context)) return null
    return try {
      val manager = context.getSystemService(MediaSessionManager::class.java) ?: return null
      val controllers = manager.getActiveSessions(component(context))
      choose(controllers.mapNotNull { CurrentMedia.from(it, it.metadata, it.playbackState) })
    } catch (_: SecurityException) {
      null
    }
  }

  private fun choose(sessions: List<CurrentMedia>): CurrentMedia? =
    sessions.maxByOrNull { if (it.isPlaying) 2 else if (it.state == PlaybackState.STATE_PAUSED) 1 else 0 }

  class Observer(context: Context, private val changed: (CurrentMedia?) -> Unit) {
    private data class ObservedController(
      val controller: MediaController,
      val callback: MediaController.Callback,
      var metadata: MediaMetadata?,
      var playback: PlaybackState?
    )

    private val context = context.applicationContext
    private val manager = requireNotNull(context.getSystemService(MediaSessionManager::class.java))
    private val handler = Handler(Looper.getMainLooper())
    private val controllers = mutableMapOf<MediaSession.Token, ObservedController>()
    private val sessionsChanged = MediaSessionManager.OnActiveSessionsChangedListener { refresh() }
    private var order = emptyList<MediaSession.Token>()
    private var registered = false

    fun start() {
      if (registered) {
        refresh()
        return
      }
      check(hasAccess(context)) { "Notification listener access is required" }
      manager.addOnActiveSessionsChangedListener(sessionsChanged, component(context), handler)
      registered = true
      try {
        update()
      } catch (error: Exception) {
        stop()
        throw error
      }
    }

    fun refresh() {
      if (!registered) return
      try {
        update()
      } catch (_: SecurityException) {
        stop()
      }
    }

    private fun update() {
      if (!hasAccess(context)) {
        stop()
        return
      }
      val active = manager.getActiveSessions(component(context))
      order = active.map { it.sessionToken }
      for (token in controllers.keys.toSet() - order.toSet()) remove(token)
      for (controller in active) {
        val token = controller.sessionToken
        if (token in controllers) continue
        val callback = object : MediaController.Callback() {
          override fun onMetadataChanged(metadata: MediaMetadata?) {
            controllers[token]?.metadata = metadata
            publish()
          }

          override fun onPlaybackStateChanged(state: PlaybackState?) {
            controllers[token]?.playback = state
            publish()
          }

          override fun onSessionDestroyed() {
            remove(token)
            publish()
          }
        }
        val entry = ObservedController(controller, callback, controller.metadata, controller.playbackState)
        controller.registerCallback(callback, handler)
        controllers[token] = entry
      }
      publish()
    }

    private fun publish() {
      if (!registered) return
      if (!hasAccess(context)) {
        stop()
        return
      }
      val sessions = order.mapNotNull { token ->
        controllers[token]?.let { CurrentMedia.from(it.controller, it.metadata, it.playback) }
      }
      changed(choose(sessions))
    }

    private fun remove(token: MediaSession.Token) {
      controllers.remove(token)?.let { it.controller.unregisterCallback(it.callback) }
    }

    fun stop(notify: Boolean = true) {
      if (registered) manager.removeOnActiveSessionsChangedListener(sessionsChanged)
      registered = false
      for (token in controllers.keys.toList()) remove(token)
      order = emptyList()
      if (notify) changed(null)
    }
  }
}

internal data class CurrentMedia(
  val packageName: String,
  val title: String,
  val artist: String,
  val manualOnly: Boolean,
  val album: String?,
  val duration: Long,
  val mediaId: String?,
  val token: MediaSession.Token,
  val playback: PlaybackState,
  private val metadata: MediaMetadata
) {
  val state: Int get() = playback.state
  val isPlaying: Boolean get() = state == PlaybackState.STATE_PLAYING
  val isMoving: Boolean get() = isPlaying || state == PlaybackState.STATE_FAST_FORWARDING ||
    state == PlaybackState.STATE_REWINDING
  val playbackSpeed: Float get() = playback.playbackSpeed.takeIf(Float::isFinite) ?: 0f
  val lastPositionUpdateTime: Long? get() = playback.lastPositionUpdateTime.takeIf { it > 0 }

  val fingerprint: String by lazy {
    digest(title, artist, duration.toString())
  }

  val workIdentity: String by lazy {
    digest(fingerprint, packageName, album.orEmpty(), mediaId.orEmpty())
  }

  val sessionKey: String by lazy {
    digest(workIdentity, token.hashCode().toString(), manualOnly.toString())
  }

  val artwork: Bitmap?
    get() = metadata.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
      ?: metadata.getBitmap(MediaMetadata.METADATA_KEY_ART)
      ?: metadata.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)

  val artworkUri: String?
    get() = metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
      ?: metadata.getString(MediaMetadata.METADATA_KEY_ART_URI)
      ?: metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI)

  fun hasSameMetadata(other: CurrentMedia?) = metadata === other?.metadata

  fun position(): Long? =
    playbackPositionAt(
      playback.position, duration, playbackSpeed,
      isMoving,
      lastPositionUpdateTime, SystemClock.elapsedRealtime()
    )

  companion object {
    fun from(controller: MediaController, metadata: MediaMetadata?, playback: PlaybackState?): CurrentMedia? {
      if (metadata == null || playback == null) return null
      if (playback.state in setOf(PlaybackState.STATE_NONE, PlaybackState.STATE_STOPPED, PlaybackState.STATE_ERROR)) {
        return null
      }
      val labels = mediaLabels(
        metadata.getString(MediaMetadata.METADATA_KEY_TITLE),
        metadata.getString(MediaMetadata.METADATA_KEY_ARTIST),
        metadata.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST),
        metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE),
        metadata.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
      ) ?: return null
      val duration = metadata.getLong(MediaMetadata.METADATA_KEY_DURATION).takeIf { it / 1000 in 1L..3600L }
        ?: return null
      return CurrentMedia(
        controller.packageName, labels.title, labels.artist, labels.manualOnly,
        metadata.getString(MediaMetadata.METADATA_KEY_ALBUM),
        duration, metadata.getString(MediaMetadata.METADATA_KEY_MEDIA_ID), controller.sessionToken,
        playback, metadata
      )
    }

    fun digest(vararg parts: String): String {
      val key = parts.joinToString(separator = "") { "${it.length}:$it" }
      return MessageDigest.getInstance("SHA-256").digest(key.toByteArray())
        .joinToString("") { "%02x".format(it) }
    }
  }
}

// Some players only provide the fields used in Android's compact media controls.
internal fun mediaLabel(vararg fields: String?): String? =
  fields.firstNotNullOfOrNull { field -> field?.trim()?.takeIf { it.length in 1..200 } }

internal data class MediaLabels(val title: String, val artist: String, val manualOnly: Boolean)

// DISPLAY_SUBTITLE can be a podcast description. A compact-only media card
// is safe to display locally, but never evidence of a particular performer.
internal fun mediaLabels(
  title: String?, artist: String?, albumArtist: String?, displayTitle: String?, subtitle: String?
): MediaLabels? {
  val primary = mediaLabel(title, displayTitle) ?: return null
  val credit = mediaLabel(artist, albumArtist)
  if (credit != null) return MediaLabels(primary, credit, false)
  if (mediaLabel(displayTitle) == null) return null
  return MediaLabels(primary, mediaLabel(subtitle) ?: return null, true)
}

internal fun playbackPositionAt(
  position: Long,
  duration: Long,
  speed: Float,
  isMoving: Boolean,
  updatedAt: Long?,
  now: Long
): Long? {
  if (position < 0) return null
  val elapsed = updatedAt?.let { (now - it).coerceAtLeast(0) } ?: 0L
  val adjustment = if (isMoving) elapsed.toDouble() * speed else 0.0
  return (position + adjustment).coerceIn(0.0, duration.toDouble()).toLong()
}
