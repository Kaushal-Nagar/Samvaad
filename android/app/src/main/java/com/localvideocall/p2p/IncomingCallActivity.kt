package com.localvideocall.p2p

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.localvideocall.MainActivity
import com.localvideocall.R
import kotlin.math.abs

/**
 * Native full-screen incoming-call screen (works over the lock screen and when the React UI is
 * closed). Accept → opens the app straight into the call; Decline → rejects natively.
 * Closes itself as soon as the call leaves the "incoming" state (caller cancelled, timeout...).
 */
class IncomingCallActivity : Activity() {

  private val manager by lazy { CallManager.get(this) }
  private val watcher: (String) -> Unit = { state ->
    if (state != "incoming") runOnUiThread { finishAndRemoveTask() }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    window.statusBarColor = Color.TRANSPARENT
    window.navigationBarColor = Color.parseColor("#0A0812")

    if (manager.currentCallState != "incoming") {
      finishAndRemoveTask()
      return
    }
    val name = intent.getStringExtra(EXTRA_NAME) ?: manager.currentPeerName
    val from = intent.getStringExtra(EXTRA_FROM) ?: ""
    setContentView(buildUi(name, from))
    manager.watchCallState(watcher)
  }

  override fun onDestroy() {
    manager.unwatchCallState(watcher)
    super.onDestroy()
  }

  @Deprecated("Back must not dismiss a ringing call silently")
  override fun onBackPressed() = Unit

  private fun accept() {
    val km = getSystemService(KeyguardManager::class.java)
    val open = {
      startActivity(
        Intent(this, MainActivity::class.java)
          .setAction(MainActivity.ACTION_ANSWER)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      )
      finishAndRemoveTask()
    }
    if (km != null && km.isKeyguardLocked) {
      km.requestDismissKeyguard(
        this,
        object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() = open()
        },
      )
    } else {
      open()
    }
  }

  private fun decline() {
    manager.rejectFromSystemUi()
    finishAndRemoveTask()
  }

  // ---------------------------------------------------------------- UI (programmatic, no XML)

  private fun dp(v: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

  private fun font(file: String): Typeface =
    runCatching { Typeface.createFromAsset(assets, "fonts/$file") }.getOrDefault(Typeface.DEFAULT)

  private fun buildUi(name: String, from: String): View {
    val root = FrameLayout(this).apply {
      background = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(Color.parseColor("#2C2040"), Color.parseColor("#120E1A"), Color.parseColor("#0A0812")),
      )
    }

    val center = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(96), dp(24), 0)
    }
    center.addView(text("Incoming video call", 15f, "#D8B4FE", "Poppins-Regular.ttf"))
    center.addView(avatar(name), LinearLayout.LayoutParams(dp(150), dp(150)).apply { topMargin = dp(36); bottomMargin = dp(24) })
    center.addView(text(name, 28f, "#FFFFFF", "Poppins-SemiBold.ttf"))
    if (from.isNotEmpty()) center.addView(text(from, 14f, "#B3FFFFFF", "Poppins-Regular.ttf"))
    center.addView(text("Samvaad · same Wi-Fi", 12f, "#80FFFFFF", "Poppins-Regular.ttf").apply { setPadding(0, dp(10), 0, 0) })
    root.addView(center, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP))

    val actions = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER
      setPadding(0, 0, 0, dp(72))
    }
    actions.addView(action("Decline", "#FF3B30", R.drawable.ic_call_decline) { decline() }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    actions.addView(action("Accept", "#34C759", R.drawable.ic_call_accept_video) { accept() }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    root.addView(actions, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
    return root
  }

  private fun text(value: String, sp: Float, color: String, fontFile: String) = TextView(this).apply {
    text = value
    setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
    setTextColor(Color.parseColor(color))
    typeface = font(fontFile)
    gravity = Gravity.CENTER
    includeFontPadding = false
  }

  /** Same colour as the JS avatar (djb2 hash of the name into the shared palette) + initials. */
  private fun avatar(name: String) = TextView(this).apply {
    var h = 5381
    for (c in name) h = (h shl 5) + h + c.code
    val color = AVATAR_COLORS[abs(h) % AVATAR_COLORS.size]
    background = GradientDrawable().apply {
      shape = GradientDrawable.OVAL
      setColor(Color.parseColor(color))
      setStroke(dp(3), Color.parseColor("#792983"))
    }
    text = name.split(" ").mapNotNull { it.firstOrNull()?.uppercaseChar() }.take(2).joinToString("")
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 48f)
    setTextColor(Color.WHITE)
    typeface = font("Poppins-Bold.ttf")
    gravity = Gravity.CENTER
    includeFontPadding = false
  }

  private fun action(label: String, color: String, icon: Int, onClick: () -> Unit) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_HORIZONTAL
    val button = ImageView(context).apply {
      setImageResource(icon)
      scaleType = ImageView.ScaleType.CENTER
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor(color))
      }
      contentDescription = label
      setOnClickListener { onClick() }
    }
    addView(button, LinearLayout.LayoutParams(dp(76), dp(76)))
    addView(text(label, 13f, "#FFFFFF", "Poppins-Regular.ttf").apply { setPadding(0, dp(8), 0, 0) })
  }

  companion object {
    const val EXTRA_NAME = "name"
    const val EXTRA_FROM = "from"
    private val AVATAR_COLORS = arrayOf("#7D269F", "#9660AB", "#F09536", "#2E8B6E", "#C2416B", "#4C5FD5", "#8A5A2B", "#5B3E96")
  }
}
