package expo.modules.medianotificationlistener

// Small, alpha-weighted sample from Android's ARGB bitmap pixels.
internal fun coverColor(pixels: IntArray): String? {
  var weight = 0L
  var red = 0L
  var green = 0L
  var blue = 0L
  for (pixel in pixels) {
    val alpha = (pixel ushr 24).toLong()
    weight += alpha
    red += ((pixel ushr 16) and 255) * alpha
    green += ((pixel ushr 8) and 255) * alpha
    blue += (pixel and 255) * alpha
  }
  if (weight == 0L) return null
  fun channel(sum: Long) = ((sum + weight / 2) / weight).toString(16).padStart(2, '0')
  return "#" + channel(red) + channel(green) + channel(blue)
}
