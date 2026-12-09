package expo.modules.medianotificationlistener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PlaybackPositionTest {
  @Test fun playingUsesUpdatedPositionAndSpeed() {
    assertEquals(4_000L, playbackPositionAt(1_000, 20_000, 1.5f, true, 3_000, 5_000))
  }

  @Test fun pausedOrMissingTimestampKeepsReportedPosition() {
    assertEquals(1_000L, playbackPositionAt(1_000, 20_000, 2f, false, 3_000, 5_000))
    assertEquals(1_000L, playbackPositionAt(1_000, 20_000, 2f, true, null, 5_000))
    assertEquals(1_000L, playbackPositionAt(1_000, 20_000, 2f, true, 5_100, 5_000))
    assertNull(playbackPositionAt(-1, 20_000, 1f, true, 3_000, 5_000))
  }

  @Test fun calculatedPositionStaysWithinTheTrack() {
    assertEquals(20_000L, playbackPositionAt(18_000, 20_000, 2f, true, 3_000, 5_000))
    assertEquals(0L, playbackPositionAt(1_000, 20_000, -2f, true, 3_000, 5_000))
  }
}
