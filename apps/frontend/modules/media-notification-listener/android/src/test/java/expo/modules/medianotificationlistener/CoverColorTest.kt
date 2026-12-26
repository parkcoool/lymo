package expo.modules.medianotificationlistener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CoverColorTest {
  @Test fun emptyOrTransparentIsNoColor() {
    assertNull(coverColor(intArrayOf()))
    assertNull(coverColor(intArrayOf(0x0000eeee)))
  }

  @Test fun alphaAndShadowsArePreserved() {
    assertEquals("#0a7f01", coverColor(intArrayOf(0xff0a7f01.toInt(), 0x00ffffff)))
    assertEquals("#800080", coverColor(intArrayOf(0xffff0000.toInt(), 0xff0000ff.toInt())))
    assertEquals("#ffffff", coverColor(IntArray(256) { -1 }))
    assertEquals("#555555", coverColor(intArrayOf(0x7fffffff, 0xff000000.toInt())))
  }
}
