package expo.modules.medianotificationlistener

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import androidx.startup.Initializer
import androidx.work.WorkManagerInitializer
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.auth.FirebaseAuth

class InsightInitializer : Initializer<Unit> {
  override fun create(context: Context) {
    FirebaseApp.initializeApp(context)?.let { app ->
      if (InsightSettings.usesDemoEmulators(context, app)) {
        InsightSettings.emulatorHost(context)?.let { FirebaseAuth.getInstance(app).useEmulator(it, 9099) }
      } else {
        FirebaseAppCheck.getInstance(app).installAppCheckProviderFactory(insightAppCheckProvider(), true)
      }
    }
    val app = context.applicationContext as Application
    app.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
      private var started = 0

      override fun onActivityStarted(activity: Activity) {
        if (started++ == 0) InsightSettings.setAppVisible(app, true)
      }

      override fun onActivityStopped(activity: Activity) {
        if (--started == 0) InsightSettings.setAppVisible(app, false)
      }

      override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
      override fun onActivityResumed(activity: Activity) = Unit
      override fun onActivityPaused(activity: Activity) = Unit
      override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
      override fun onActivityDestroyed(activity: Activity) = Unit
    })
  }

  override fun dependencies(): List<Class<out Initializer<*>>> = listOf(WorkManagerInitializer::class.java)
}
