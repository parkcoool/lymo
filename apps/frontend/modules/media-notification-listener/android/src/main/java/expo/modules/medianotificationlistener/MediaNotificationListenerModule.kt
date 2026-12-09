package expo.modules.medianotificationlistener

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Base64
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import kotlin.math.roundToInt

class MediaNotificationListenerModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext).applicationContext
  private val handler = Handler(Looper.getMainLooper())
  private var observer: MediaSessions.Observer? = null
  @Volatile private var current: CurrentMedia? = null
  @Volatile private var encodedArtwork: String? = null
  private var artwork: Bitmap? = null
  private var artworkGeneration: Int? = null

  override fun definition() = ModuleDefinition {
    Name("MediaNotificationListener")
    Events("onMediaSessionChanged")

    Function("hasNotificationListenerPermission") { MediaSessions.hasAccess(context) }
    Function("openNotificationListenerSettings") {
      context.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    Function("getCurrentPlaybackClock") { clock(authorizedCurrent()) }
    Function("getCurrentMediaSession") { snapshot(authorizedCurrent()) }

    AsyncFunction("startObservingMediaSession") {
      val mediaObserver = observer ?: MediaSessions.Observer(context, ::onMediaChanged)
        .also { observer = it }
      mediaObserver.start()
    }.runOnQueue(Queues.MAIN)

    Function("stopObservingMediaSession") { handler.post { stop() }; Unit }
    OnActivityEntersForeground { observer?.refresh() }
    OnDestroy { handler.post { stop() } }
  }

  private fun authorizedCurrent(): CurrentMedia? =
    current?.takeIf { MediaSessions.hasAccess(context) }

  private fun onMediaChanged(media: CurrentMedia?) {
    val previous = current
    if (media?.hasSameMetadata(previous) == true && previous?.token == media.token) {
      current = media
      return
    }
    val identityChanged = previous?.sessionKey != media?.sessionKey
    val uriChanged = previous?.artworkUri != media?.artworkUri
    val newArtwork = media?.artwork
    val generation = newArtwork?.generationId
    val artworkChanged = when {
      newArtwork == null || artwork == null -> newArtwork !== artwork
      newArtwork === artwork -> generation != artworkGeneration
      else -> newArtwork.isRecycled || artwork?.isRecycled == true || !newArtwork.sameAs(artwork)
    }
    if (identityChanged || uriChanged || artworkChanged) {
      artwork = newArtwork
      artworkGeneration = generation
      encodedArtwork = newArtwork?.let(::encodeArtwork)
    }
    current = media
    if (identityChanged || uriChanged || artworkChanged) {
      sendEvent("onMediaSessionChanged", snapshot(media))
    }
  }

  private fun encodeArtwork(bitmap: Bitmap): String? {
    if (bitmap.isRecycled) return null
    return runCatching {
      val scale = minOf(1.0, 384.0 / maxOf(bitmap.width, bitmap.height))
      val thumbnail = if (scale == 1.0) bitmap else Bitmap.createScaledBitmap(
        bitmap, (bitmap.width * scale).roundToInt().coerceAtLeast(1),
        (bitmap.height * scale).roundToInt().coerceAtLeast(1), true
      )
      val output = ByteArrayOutputStream()
      if (!thumbnail.compress(Bitmap.CompressFormat.PNG, 100, output)) return null
      "data:image/png;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
    }.getOrNull()
  }

  private fun clock(media: CurrentMedia?): Map<String, Any?> {
    if (media == null) return mapOf("hasSession" to false)
    return mapOf(
      "hasSession" to true,
      "sessionKey" to media.sessionKey,
      "position" to media.position(),
      "lastPositionUpdateTime" to media.lastPositionUpdateTime,
      "playbackSpeed" to media.playbackSpeed,
      "isPlaying" to media.isPlaying
    )
  }

  private fun snapshot(media: CurrentMedia?): Map<String, Any?> {
    if (media == null) return clock(null)
    return clock(media) + mapOf(
      "packageName" to media.packageName,
      "title" to media.title,
      "artist" to media.artist,
      "album" to media.album.orEmpty(),
      "durationInMs" to media.duration,
      "albumArtBase64" to encodedArtwork
    )
  }

  private fun stop() {
    observer?.stop()
    observer = null
  }
}
