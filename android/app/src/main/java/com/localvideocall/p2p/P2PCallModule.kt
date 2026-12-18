package com.localvideocall.p2p

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import org.json.JSONObject

/**
 * TurboModule exposed to JS as `P2PCall`. Pure delegation to [CallManager];
 * every native notification is emitted through the codegen `onCallEvent` emitter.
 */
@ReactModule(name = NativeP2PCallSpec.NAME)
class P2PCallModule(reactContext: ReactApplicationContext) : NativeP2PCallSpec(reactContext) {

  private val manager = CallManager.get(reactContext).also { m ->
    m.attachSink(this) { type, payload -> emitEvent(type, payload) }
  }

  private fun emitEvent(type: String, payload: JSONObject) {
    val map = Arguments.createMap().apply {
      putString("type", type)
      putString("payload", payload.toString())
    }
    emitOnCallEvent(map)
  }

  private fun Promise.asReply() = object : CallManager.Reply {
    override fun resolve(value: Any?) = this@asReply.resolve(value)
    override fun reject(code: String, message: String) = this@asReply.reject(code, message)
  }

  override fun startLocalServer(promise: Promise) = manager.startLocalServer(promise.asReply())
  override fun stopLocalServer(promise: Promise) = manager.stopLocalServer(promise.asReply())
  override fun startDiscovery() = manager.startDiscovery()
  override fun stopDiscovery() = manager.stopDiscovery()
  override fun connectToHost(ip: String, port: Double, roomId: String, promise: Promise) =
    manager.connectToHost(ip, port.toInt(), roomId, promise.asReply())
  override fun disconnect(promise: Promise) = manager.disconnect(promise.asReply())
  override fun startVideoCall(promise: Promise) = manager.startVideoCall(promise.asReply())
  override fun acceptCall(promise: Promise) = manager.acceptCall(promise.asReply())
  override fun rejectCall(promise: Promise) = manager.rejectCall(promise.asReply())
  override fun endCall(promise: Promise) = manager.endCall(promise.asReply())
  override fun switchCamera(promise: Promise) = manager.switchCamera(promise.asReply())
  override fun toggleMicrophone(promise: Promise) = manager.toggleMicrophone(promise.asReply())
  override fun toggleCamera(promise: Promise) = manager.toggleCamera(promise.asReply())
  override fun setAppInBackground(background: Boolean) = manager.setAppInBackground(background)
  override fun setDeviceName(name: String) = manager.setDeviceName(name)
  override fun setAudioRoute(route: String, promise: Promise) = manager.setAudioRoute(route, promise.asReply())

  private val isTranssion: Boolean
    get() = Build.MANUFACTURER.lowercase() in setOf("infinix", "tecno", "itel", "transsion")

  override fun getCallAlertStatus(): String {
    val ctx = reactApplicationContext
    val nm = ctx.getSystemService(NotificationManager::class.java)
    val fullScreen = if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true
    val pm = ctx.getSystemService(PowerManager::class.java)
    val battery = pm.isIgnoringBatteryOptimizations(ctx.packageName)
    return JSONObject()
      .put("fullScreenAllowed", fullScreen)
      .put("batteryUnrestricted", battery)
      .put("oemBackgroundManager", if (isTranssion) "Phone Master" else JSONObject.NULL)
      .toString()
  }

  @SuppressLint("BatteryLife")
  override fun openCallAlertSettings(kind: String) {
    val ctx = reactApplicationContext
    val pkg = Uri.parse("package:${ctx.packageName}")
    val candidates = when (kind) {
      "fullScreen" -> listOfNotNull(
        if (Build.VERSION.SDK_INT >= 34) Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) else null,
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName),
      )
      "battery" -> listOf(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg))
      else -> listOf(
        // Transsion (Infinix/Tecno/itel) Phone Master: app launch / background management
        Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity")),
        Intent().setComponent(ComponentName("com.transsion.phonemaster", "com.cyin.himgr.applicationmanager.view.activities.AppManagerActivity")),
      )
    } + Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
    for (intent in candidates) {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (runCatching { ctx.startActivity(intent) }.isSuccess) return
    }
  }

  @SuppressLint("HardwareIds")
  override fun getStableDeviceId(): String =
    Settings.Secure.getString(reactApplicationContext.contentResolver, Settings.Secure.ANDROID_ID) ?: ""
  override fun getLocalIpAddresses(promise: Promise) = manager.getLocalIpAddresses(promise.asReply())
  override fun getState(promise: Promise) = manager.getState(promise.asReply())

  override fun invalidate() {
    // The room/call outlives the UI (HostingService); only stop delivering events to this runtime.
    manager.detachSink(this)
    super.invalidate()
  }
}
