package expo.modules.medianotificationlistener

import com.google.firebase.appcheck.AppCheckProviderFactory
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory

internal fun insightAppCheckProvider(): AppCheckProviderFactory = DebugAppCheckProviderFactory.getInstance()
