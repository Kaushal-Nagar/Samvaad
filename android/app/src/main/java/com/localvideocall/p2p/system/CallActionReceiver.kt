package com.localvideocall.p2p.system

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.localvideocall.p2p.CallManager

/** Handles "Decline" from the incoming-call notification without opening the app. */
class CallActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_DECLINE) {
      CallManager.get(context).rejectFromSystemUi()
    }
  }

  companion object {
    const val ACTION_DECLINE = "com.localvideocall.DECLINE_CALL"
  }
}
