package com.localvideocall

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Bundle
import com.localvideocall.p2p.CallManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "LocalVideoCall"

  /**
   * Returns the instance of the [ReactActivityDelegate].
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    handleCallIntent(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleCallIntent(intent)
  }

  /**
   * "Answer" from the call notification / IncomingCallActivity. With camera+mic already granted
   * the call is accepted natively; otherwise the JS incoming screen stays up so the user accepts
   * there and gets the permission prompt.
   */
  private fun handleCallIntent(intent: Intent?) {
    if (intent?.action != ACTION_ANSWER) return
    intent.action = null
    val granted = listOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO).all {
      checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED
    }
    if (granted) CallManager.get(this).acceptFromSystemUi()
  }

  /** Ignore the system font-size setting: the UI is laid out at a fixed font scale. */
  override fun attachBaseContext(newBase: Context) {
    val config = Configuration(newBase.resources.configuration)
    config.fontScale = 1.0f
    super.attachBaseContext(newBase.createConfigurationContext(config))
  }

  companion object {
    const val ACTION_ANSWER = "com.localvideocall.ANSWER_CALL"
  }
}
