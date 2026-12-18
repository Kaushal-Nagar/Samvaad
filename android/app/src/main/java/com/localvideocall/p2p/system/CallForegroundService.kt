package com.localvideocall.p2p.system

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.localvideocall.MainActivity
import com.localvideocall.R

/**
 * Keeps the process (and microphone/camera access) alive while a call is running and the
 * app is backgrounded. Started when a call connects (app is in foreground then, as Android 14
 * requires for camera/microphone FGS types) and stopped when the call ends.
 */
class CallForegroundService : Service() {

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    ensureChannel(this)
    val notification = buildNotification(intent?.getStringExtra(EXTRA_TEXT) ?: "Video call in progress")
    val types = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
    } else {
      0
    }
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, types)
    } catch (e: Exception) {
      // Camera type can be refused (e.g. permission revoked) – keep the call alive on audio.
      Log.w(TAG, "camera|microphone FGS refused, retrying microphone only: ${e.message}")
      try {
        val micOnly = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        } else {
          0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, micOnly)
      } catch (e2: Exception) {
        Log.e(TAG, "Foreground service refused", e2)
        stopSelf()
      }
    }
    return START_NOT_STICKY
  }

  private fun buildNotification(text: String): Notification {
    val open = PendingIntent.getActivity(
      this, 0,
      Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_samvaad)
      .setColor(0xFF7D269F.toInt())
      .setContentTitle("Samvaad")
      .setContentText(text)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setContentIntent(open)
      .build()
  }

  companion object {
    private const val TAG = "P2P/CallFgs"
    private const val CHANNEL_ID = "p2p_call_ongoing_v2"
    private const val NOTIFICATION_ID = 4201
    private const val EXTRA_TEXT = "text"

    fun start(context: Context, text: String) {
      val intent = Intent(context, CallForegroundService::class.java).putExtra(EXTRA_TEXT, text)
      try {
        context.startForegroundService(intent)
      } catch (e: Exception) {
        Log.w(TAG, "Unable to start foreground service: ${e.message}")
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, CallForegroundService::class.java))
    }

    private fun ensureChannel(context: Context) {
      val nm = context.getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(CHANNEL_ID) == null) {
        nm.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Ongoing call", NotificationManager.IMPORTANCE_DEFAULT).apply {
            setSound(null, null) // silent, but still shown in the status bar
            enableVibration(false)
          },
        )
      }
    }
  }
}
