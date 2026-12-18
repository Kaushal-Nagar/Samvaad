package com.localvideocall.p2p.system

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import com.localvideocall.R

/**
 * Plays the app's own call sounds (res/raw, synthesized for this app, no system ringtone):
 * - [startRingtone]: incoming call on the Host. Uses the ring stream/volume and honours the
 *   ringer mode (silent → nothing, vibrate → vibration only, normal → sound + vibration).
 * - [startRingback]: what the caller hears while the Host is ringing.
 * [stop] is idempotent and called on every call-state change away from ringing.
 */
class CallTonePlayer(private val context: Context) {

  private val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var player: MediaPlayer? = null
  private var vibrating = false
  private var current: Tone? = null

  private enum class Tone { RINGTONE, RINGBACK }

  private val vibrator: Vibrator? by lazy {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }
  }

  fun startRingtone() {
    if (current == Tone.RINGTONE) return
    stop()
    current = Tone.RINGTONE
    when (am.ringerMode) {
      AudioManager.RINGER_MODE_SILENT -> Unit
      AudioManager.RINGER_MODE_VIBRATE -> vibrate()
      else -> {
        play(
          R.raw.lvc_ringtone,
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build(),
        )
        vibrate()
      }
    }
  }

  fun startRingback() {
    if (current == Tone.RINGBACK) return
    stop()
    current = Tone.RINGBACK
    play(
      R.raw.lvc_ringback,
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build(),
    )
  }

  private fun play(resId: Int, attrs: AudioAttributes) {
    try {
      val afd = context.resources.openRawResourceFd(resId)
      player = MediaPlayer().apply {
        setAudioAttributes(attrs)
        setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
        afd.close()
        isLooping = true
        setOnPreparedListener { it.start() }
        prepareAsync()
      }
    } catch (e: Exception) {
      Log.w(TAG, "Tone playback failed: ${e.message}")
      player = null
    }
  }

  private fun vibrate() {
    val v = vibrator ?: return
    if (!v.hasVibrator()) return
    // 0.8 s buzz, 1.2 s pause, repeating
    v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 800, 1200), 0))
    vibrating = true
  }

  fun stop() {
    current = null
    player?.let {
      runCatching { it.stop() }
      runCatching { it.release() }
    }
    player = null
    if (vibrating) {
      runCatching { vibrator?.cancel() }
      vibrating = false
    }
  }

  companion object {
    private const val TAG = "P2P/CallTone"
  }
}
