package expo.modules.medianotificationlistener

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import com.google.firebase.FirebaseApp
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MediaInsightServiceModule : Module() {
  private val context: Context get() = requireNotNull(appContext.reactContext).applicationContext

  override fun definition() = ModuleDefinition {
    Name("MediaInsightService")

    Function("applySettings") { enabled: Boolean, frequency: String, language: String ->
      InsightSettings.apply(context, enabled, frequency, language)
    }
    Function("getInsightConsent") { InsightSettings.configuration(context).enabled }
    Function("getNotificationFrequency") { InsightSettings.storedFrequency(context) }
    Function("hasPostNotificationPermission") { InsightSettings.canNotify(context) }
    Function("openNotificationSettings") { openNotificationSettings() }
    Function("requestPostNotificationPermission") {
      val activity = appContext.currentActivity
      if (activity != null) activity.runOnUiThread { requestPermission() }
    }
    Function("setDebugEmulatorHost") { host: String ->
      if (InsightSettings.usesDemoEmulators(context, FirebaseApp.getInstance())) {
        InsightSettings.setEmulatorHost(context, host)
      }
    }
    OnActivityEntersForeground { MediaNotificationListenerService.refreshInsight(context) }
  }

  private fun requestPermission() {
    InsightSettings.createChannel(context)
    val activity = appContext.currentActivity ?: return
    if (InsightSettings.canNotify(context)) return
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || InsightSettings.isChannelBlocked(context) ||
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED ||
      (InsightSettings.hasRequestedPermission(context) &&
        !activity.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))
    ) {
      openNotificationSettings()
      return
    }
    InsightSettings.markPermissionRequested(context)
    ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1001)
  }

  private fun openNotificationSettings() {
    InsightSettings.createChannel(context)
    val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (InsightSettings.isChannelBlocked(context)) {
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
          .putExtra(Settings.EXTRA_CHANNEL_ID, InsightSettings.CHANNEL_ID)
      } else {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
      }
    } else appDetailsIntent()
    try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: ActivityNotFoundException) {
      context.startActivity(appDetailsIntent().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }

  private fun appDetailsIntent() =
    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
}
