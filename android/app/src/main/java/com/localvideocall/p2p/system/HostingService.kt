package com.localvideocall.p2p.system

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.net.wifi.WifiManager
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import com.localvideocall.MainActivity
import com.localvideocall.R

/**
 * Keeps the Host's room (signaling server + NSD) alive while the app UI is backgrounded or swiped
 * away from recents. Ongoing notification with a "Stop" action. Started/stopped by CallManager.
 */
class HostingService : Service() {

  // Some OEMs (e.g. Transsion HiOS "Hiber") freeze background processes even with a foreground
  // service; a held wake lock keeps the signaling threads running so heartbeats and incoming calls
  // still work. The Wi-Fi lock stops the radio from power-saving away LAN packets.
  private var wakeLock: PowerManager.WakeLock? = null
  private var wifiLock: WifiManager.WifiLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  private fun acquireLocks() {
    if (wakeLock?.isHeld != true) {
      wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LocalVideoCall:hosting")
        .apply {
          setReferenceCounted(false)
          acquire()
        }
    }
    if (wifiLock?.isHeld != true) {
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        WifiManager.WIFI_MODE_FULL_LOW_LATENCY
      } else {
        @Suppress("DEPRECATION")
        WifiManager.WIFI_MODE_FULL_HIGH_PERF
      }
      wifiLock = (applicationContext.getSystemService(WIFI_SERVICE) as WifiManager)
        .createWifiLock(mode, "LocalVideoCall:hosting")
        .apply {
          setReferenceCounted(false)
          acquire()
        }
    }
  }

  private fun releaseLocks() {
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    wifiLock?.let { if (it.isHeld) it.release() }
    wifiLock = null
  }

  override fun onDestroy() {
    releaseLocks()
    super.onDestroy()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      com.localvideocall.p2p.CallManager.get(this).stopHostingFromSystemUi()
      stopSelf()
      return START_NOT_STICKY
    }
    ensureChannel(this)
    val room = intent?.getStringExtra(EXTRA_ROOM) ?: ""
    val name = intent?.getStringExtra(EXTRA_NAME) ?: ""
    val open = PendingIntent.getActivity(
      this, 20, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val stop = PendingIntent.getService(
      this, 21, Intent(this, HostingService::class.java).setAction(ACTION_STOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_samvaad)
      .setColor(0xFF7D269F.toInt())
      .setContentTitle("Hosting as $name")
      .setContentText("Room $room · visible to devices on this Wi-Fi")
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setContentIntent(open)
      .addAction(0, "Stop hosting", stop)
      .build()
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE else 0
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type)
      acquireLocks()
    } catch (e: Exception) {
      Log.w(TAG, "Hosting foreground service refused: ${e.message}")
      stopSelf()
    }
    return START_NOT_STICKY
  }

  companion object {
    private const val TAG = "P2P/HostingService"
    private const val CHANNEL_ID = "p2p_hosting_v2"
    private const val NOTIFICATION_ID = 4203
    private const val EXTRA_ROOM = "room"
    private const val EXTRA_NAME = "name"
    const val ACTION_STOP = "com.localvideocall.STOP_HOSTING"

    fun start(context: Context, roomId: String, name: String) {
      val i = Intent(context, HostingService::class.java).putExtra(EXTRA_ROOM, roomId).putExtra(EXTRA_NAME, name)
      try {
        context.startForegroundService(i)
      } catch (e: Exception) {
        Log.w(TAG, "Unable to start hosting service: ${e.message}")
      }
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, HostingService::class.java))
    }

    private fun ensureChannel(context: Context) {
      val nm = context.getSystemService(NotificationManager::class.java)
      if (nm.getNotificationChannel(CHANNEL_ID) == null) {
        nm.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Hosting a room", NotificationManager.IMPORTANCE_DEFAULT).apply {
            setSound(null, null) // silent, but still shown in the status bar
            enableVibration(false)
          })
      }
    }
  }
}
