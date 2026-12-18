package com.localvideocall.p2p

import android.content.Context
import android.graphics.SurfaceTexture
import android.view.TextureView
import com.localvideocall.p2p.media.EglProvider
import com.localvideocall.p2p.media.VideoRouter
import org.webrtc.EglBase
import org.webrtc.EglRenderer
import org.webrtc.GlRectDrawer
import org.webrtc.VideoFrame
import org.webrtc.VideoSink
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Native video surface, a [TextureView] rendered by WebRTC's [EglRenderer].
 *
 * TextureView (unlike SurfaceView) is composited inside the normal view hierarchy, so React
 * Native's `borderRadius` + `overflow: hidden` on a parent clip it correctly (rounded PiP) and
 * no z-order hacks are needed for overlapping videos.
 *
 * Subscribes to the local or remote track through [VideoRouter] while attached to a window.
 * Scaling is "cover": the frame is cropped to the view's aspect ratio.
 */
class P2PVideoView(context: Context) : TextureView(context), TextureView.SurfaceTextureListener, VideoSink {

  private val renderer = EglRenderer("P2PVideoView")
  private var streamKind = VideoRouter.REMOTE
  private var attached = false
  private var released = false

  init {
    renderer.init(EglProvider.eglBase.eglBaseContext, EglBase.CONFIG_PLAIN, GlRectDrawer())
    surfaceTextureListener = this
    isOpaque = false
  }

  fun setStreamKind(kind: String) {
    if (kind == streamKind) return
    if (attached) VideoRouter.detach(streamKind, this)
    streamKind = kind
    if (attached) VideoRouter.attach(streamKind, this)
  }

  fun setMirror(mirror: Boolean) = renderer.setMirror(mirror)

  /** Only "cover" is supported with TextureView; kept for API compatibility. */
  @Suppress("UNUSED_PARAMETER")
  fun setScaleMode(mode: String) = Unit

  override fun onFrame(frame: VideoFrame) = renderer.onFrame(frame)

  // ---- SurfaceTexture lifecycle

  override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
    if (released) return
    renderer.createEglSurface(surface)
    updateAspect(width, height)
  }

  override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) =
    updateAspect(width, height)

  override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
    val latch = CountDownLatch(1)
    renderer.releaseEglSurface { latch.countDown() }
    latch.await(1, TimeUnit.SECONDS)
    return true
  }

  override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit

  private fun updateAspect(width: Int, height: Int) {
    if (width > 0 && height > 0) renderer.setLayoutAspectRatio(width.toFloat() / height)
  }

  // ---- track subscription

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (released) return
    attached = true
    VideoRouter.attach(streamKind, this)
  }

  override fun onDetachedFromWindow() {
    attached = false
    VideoRouter.detach(streamKind, this)
    super.onDetachedFromWindow()
  }

  fun dispose() {
    if (released) return
    released = true
    VideoRouter.detach(streamKind, this)
    renderer.release()
  }
}
