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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import kotlin.math.roundToInt

class MediaNotificationListenerModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext).applicationContext
  private val handler = Handler(Looper.getMainLooper())
  private var observer: MediaSessions.Observer? = null
  @Volatile private var current: CurrentMedia? = null
  private data class Cover(val uri: String, val tone: String?)
  @Volatile private var encodedArtwork: Cover? = null
  private var artwork: Bitmap? = null
  private var artworkGeneration: Int? = null
  private var rendering: Job? = null

  override fun definition() = ModuleDefinition {
    Name("MediaNotificationListener")
    Events("onMediaSessionChanged", "onPlaybackClockChanged")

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
    if (media?.hasSameMetadata(previous) == true && previous?.token == media.token &&
      artworkGeneration == media.artwork?.generationId) {
      current = media
      if (previous.playback !== media.playback) notifyClock(media)
      return
    }
    val identityChanged = previous?.sessionKey != media?.sessionKey
    val uriChanged = previous?.artworkUri != media?.artworkUri
    val newArtwork = media?.artwork
    val generation = newArtwork?.generationId
    val artworkChanged = when {
      newArtwork == null || artwork == null -> newArtwork !== artwork
      newArtwork === artwork -> generation != artworkGeneration
      // Comparing pixel buffers on the main thread stalls large album updates.
      else -> true
    }
    val changed = identityChanged || uriChanged || artworkChanged
    if (changed) {
      rendering?.cancel()
      rendering = null
      artwork = newArtwork
      artworkGeneration = generation
      encodedArtwork = null
    }
    current = media
    if (media != null && !identityChanged && previous?.playback !== media.playback) notifyClock(media)
    if (!changed) return
    // Metadata and the clock do not need to wait for a bitmap conversion.
    // Cancellation and the identity checks protect against quick track changes.
    if (identityChanged || newArtwork == null) sendEvent("onMediaSessionChanged", snapshot(media))
    if (media == null || newArtwork == null) return
    val session = media.sessionKey
    rendering = appContext.mainQueue.launch {
      val encoded = withContext(Dispatchers.Default) { encodeArtwork(newArtwork) }
      val latest = current ?: return@launch
      if (session != latest.sessionKey || artwork !== newArtwork || artworkGeneration != generation ||
        !MediaSessions.hasAccess(context)) return@launch
      encodedArtwork = encoded
      sendEvent("onMediaSessionChanged", snapshot(latest))
    }
  }

  private fun notifyClock(media: CurrentMedia) {
    sendEvent("onPlaybackClockChanged", mapOf("sessionKey" to media.sessionKey))
  }

  private fun encodeArtwork(bitmap: Bitmap): Cover? {
    if (bitmap.isRecycled) return null
    return runCatching {
      val scale = minOf(1.0, 384.0 / maxOf(bitmap.width, bitmap.height))
      val thumbnail = if (scale == 1.0) bitmap else Bitmap.createScaledBitmap(
        bitmap, (bitmap.width * scale).roundToInt().coerceAtLeast(1),
        (bitmap.height * scale).roundToInt().coerceAtLeast(1), true
      )
      val output = ByteArrayOutputStream()
      @Suppress("DEPRECATION")
      val format = if (android.os.Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
      if (!thumbnail.compress(format, 88, output)) return null
      val uri = "data:image/webp;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)
      // Use the existing, bounded thumbnail. No second decode, filesystem cache
      // or main-thread scan. Hardware bitmaps may not allow sampling pixels.
      val tone = runCatching {
        val width = thumbnail.width
        val height = thumbnail.height
        val sample = IntArray(16 * 16) { index ->
          thumbnail.getPixel((2 * (index % 16) + 1) * width / 32, (2 * (index / 16) + 1) * height / 32)
        }
        coverColor(sample)
      }.getOrNull()
      Cover(uri, tone)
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
      "isMoving" to media.isMoving,
      "isPlaying" to media.isPlaying
    )
  }

  private fun snapshot(media: CurrentMedia?): Map<String, Any?> {
    if (media == null) return clock(null)
    val cover = encodedArtwork
    return clock(media) + mapOf(
      "packageName" to media.packageName,
      "title" to media.title,
      "artist" to media.artist,
      "manualOnly" to media.manualOnly,
      "album" to media.album.orEmpty(),
      "durationInMs" to media.duration,
      "albumArtBase64" to cover?.uri,
      "albumTone" to cover?.tone
    )
  }

  private fun stop() {
    rendering?.cancel()
    rendering = null
    // A late "session disappeared" event can reach a newly mounted subscriber.
    // Stopping observation is not evidence that playback stopped.
    observer?.stop(notify = false)
    observer = null
    current = null
    artwork = null
    artworkGeneration = null
    encodedArtwork = null
  }
}
