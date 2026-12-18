package com.localvideocall.p2p.media

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject

/**
 * Call audio: routing (speaker / earpiece / wired / Bluetooth), audio focus and interruptions.
 *
 * - Starts on the loudspeaker (video-call default, like WhatsApp).
 * - When a headset or Bluetooth device connects mid-call, it is selected automatically; when the
 *   selected device disconnects, audio falls back to the speaker.
 * - Android 12+: `setCommunicationDevice`. Older: speakerphone flag + Bluetooth SCO.
 */
class CallAudioController(
  context: Context,
  private val onInterruption: (interrupted: Boolean) -> Unit,
  private val onRoutesChanged: (JSONObject) -> Unit,
) {

  private val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private val main = Handler(Looper.getMainLooper())
  private var focusRequest: AudioFocusRequest? = null
  private var savedMode = AudioManager.MODE_NORMAL
  private var savedSpeaker = false
  private var active = false
  private var selected: String = ROUTE_SPEAKER

  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    when (change) {
      AudioManager.AUDIOFOCUS_LOSS,
      AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> onInterruption(true)
      AudioManager.AUDIOFOCUS_GAIN -> onInterruption(false)
    }
  }

  private val deviceCallback = object : AudioDeviceCallback() {
    override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) {
      if (!active) return
      // Prefer a newly connected headset / Bluetooth device.
      val preferred = added.mapNotNull { routeOf(it.type) }.firstOrNull { it == ROUTE_BLUETOOTH || it == ROUTE_WIRED }
      if (preferred != null) select(preferred) else publish()
    }

    override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) {
      if (!active) return
      if (availableRoutes().none { it.first == selected }) select(ROUTE_SPEAKER) else publish()
    }
  }

  fun start() {
    if (active) return
    active = true
    savedMode = am.mode
    @Suppress("DEPRECATION")
    savedSpeaker = am.isSpeakerphoneOn

    val attrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build()
    val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
      .setAudioAttributes(attrs)
      .setOnAudioFocusChangeListener(focusListener)
      .setAcceptsDelayedFocusGain(false)
      .build()
    focusRequest = req
    am.requestAudioFocus(req)
    am.mode = AudioManager.MODE_IN_COMMUNICATION
    am.registerAudioDeviceCallback(deviceCallback, main)

    // Headset/Bluetooth already connected → use it, else loudspeaker.
    val routes = availableRoutes().map { it.first }
    select(
      when {
        ROUTE_BLUETOOTH in routes -> ROUTE_BLUETOOTH
        ROUTE_WIRED in routes -> ROUTE_WIRED
        else -> ROUTE_SPEAKER
      },
    )
  }

  /** @return false when the route is not available. */
  fun select(route: String): Boolean {
    if (!active) return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val device = am.availableCommunicationDevices.firstOrNull { routeOf(it.type) == route } ?: return false
      am.setCommunicationDevice(device)
    } else {
      @Suppress("DEPRECATION")
      when (route) {
        ROUTE_SPEAKER -> {
          stopSco()
          am.isSpeakerphoneOn = true
        }
        ROUTE_EARPIECE, ROUTE_WIRED -> {
          stopSco()
          am.isSpeakerphoneOn = false
        }
        ROUTE_BLUETOOTH -> {
          am.isSpeakerphoneOn = false
          am.startBluetoothSco()
          am.isBluetoothScoOn = true
        }
        else -> return false
      }
    }
    selected = route
    publish()
    return true
  }

  @Suppress("DEPRECATION")
  private fun stopSco() {
    if (am.isBluetoothScoOn) {
      am.isBluetoothScoOn = false
      am.stopBluetoothSco()
    }
  }

  /** (route, label) pairs, de-duplicated by route. */
  private fun availableRoutes(): List<Pair<String, String>> {
    val out = linkedMapOf<String, String>()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      am.availableCommunicationDevices.forEach { d ->
        val r = routeOf(d.type) ?: return@forEach
        if (r !in out) out[r] = labelFor(r, d.productName?.toString())
      }
    } else {
      am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).forEach { d ->
        val r = routeOf(d.type) ?: return@forEach
        if (r !in out) out[r] = labelFor(r, d.productName?.toString())
      }
    }
    if (ROUTE_SPEAKER !in out) out[ROUTE_SPEAKER] = labelFor(ROUTE_SPEAKER, null)
    return out.entries.sortedBy { ORDER.indexOf(it.key) }.map { it.key to it.value }
  }

  fun routesJson(): JSONObject {
    val arr = JSONArray()
    availableRoutes().forEach { (r, label) -> arr.put(JSONObject().put("id", r).put("label", label)) }
    return JSONObject().put("routes", arr).put("selected", selected)
  }

  private fun publish() = onRoutesChanged(routesJson())

  fun stop() {
    if (!active) return
    active = false
    runCatching { am.unregisterAudioDeviceCallback(deviceCallback) }
    focusRequest?.let { am.abandonAudioFocusRequest(it) }
    focusRequest = null
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      am.clearCommunicationDevice()
    } else {
      stopSco()
      @Suppress("DEPRECATION")
      am.isSpeakerphoneOn = savedSpeaker
    }
    am.mode = savedMode
    selected = ROUTE_SPEAKER
  }

  companion object {
    const val ROUTE_SPEAKER = "speaker"
    const val ROUTE_EARPIECE = "earpiece"
    const val ROUTE_WIRED = "wired"
    const val ROUTE_BLUETOOTH = "bluetooth"
    private val ORDER = listOf(ROUTE_SPEAKER, ROUTE_EARPIECE, ROUTE_WIRED, ROUTE_BLUETOOTH)

    fun routeOf(type: Int): String? = when (type) {
      AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> ROUTE_SPEAKER
      AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> ROUTE_EARPIECE
      AudioDeviceInfo.TYPE_WIRED_HEADSET,
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
      AudioDeviceInfo.TYPE_USB_HEADSET -> ROUTE_WIRED
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      AudioDeviceInfo.TYPE_BLE_HEADSET -> ROUTE_BLUETOOTH
      else -> null
    }

    private fun labelFor(route: String, productName: String?): String = when (route) {
      ROUTE_SPEAKER -> "Speaker"
      ROUTE_EARPIECE -> "Phone"
      ROUTE_WIRED -> "Headphones"
      else -> productName?.takeIf { it.isNotBlank() } ?: "Bluetooth"
    }
  }
}
