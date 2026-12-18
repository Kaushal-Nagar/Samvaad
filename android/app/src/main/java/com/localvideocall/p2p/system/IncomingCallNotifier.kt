package com.localvideocall.p2p.system

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import com.localvideocall.MainActivity
import com.localvideocall.R
import com.localvideocall.p2p.IncomingCallActivity

/**
 * Real incoming-call UI while the app is not in front:
 * - Android CallStyle notification (Answer / Decline buttons, call layout)
 * - full-screen intent → [IncomingCallActivity] (shown directly when locked / screen off)
 * The channel is silent: our own ringtone is played by [CallTonePlayer].
 */
class IncomingCallNotifier(private val context: Context) {

  fun showIncoming(callerName: String, from: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
      PackageManager.PERMISSION_GRANTED
    ) {
      // Without notification permission we can still try to open the call screen directly.
      runCatching { context.startActivity(fullScreenIntent(callerName, from)) }
      return
    }
    ensureChannel()
    val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    val answer = PendingIntent.getActivity(
      context, 10,
      Intent(context, MainActivity::class.java)
        .setAction(MainActivity.ACTION_ANSWER)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      flags,
    )
    val decline = PendingIntent.getBroadcast(
      context, 11, Intent(context, CallActionReceiver::class.java).setAction(CallActionReceiver.ACTION_DECLINE), flags,
    )
    val fullScreen = PendingIntent.getActivity(context, 12, fullScreenIntent(callerName, from), flags)
    val caller = Person.Builder().setName(callerName).setImportant(true).build()

    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_samvaad)
      .setColor(0xFF7D269F.toInt())
      .setContentTitle(callerName)
      .setContentText("Incoming video call")
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(fullScreen)
      .setFullScreenIntent(fullScreen, true)
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, decline, answer).setIsVideo(true))
      .build()
    NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
  }

  private fun fullScreenIntent(callerName: String, from: String) =
    Intent(context, IncomingCallActivity::class.java)
      .putExtra(IncomingCallActivity.EXTRA_NAME, callerName)
      .putExtra(IncomingCallActivity.EXTRA_FROM, from)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

  fun cancel() {
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }

  private fun ensureChannel() {
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL_ID) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Incoming calls", NotificationManager.IMPORTANCE_HIGH).apply {
          setSound(null, null) // own ringtone via CallTonePlayer
          enableVibration(false) // own vibration pattern via CallTonePlayer
          lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        },
      )
    }
  }

  companion object {
    private const val CHANNEL_ID = "p2p_incoming_call_v2"
    private const val NOTIFICATION_ID = 4202
  }
}
