package com.localvideocall.p2p.media

import org.webrtc.EglBase
import org.webrtc.VideoSink
import org.webrtc.VideoTrack

/** One EGL context shared by the capturer, codecs and every renderer view. */
object EglProvider {
  val eglBase: EglBase by lazy { EglBase.create() }
}

/**
 * Connects video tracks to renderer views regardless of which appears first.
 * Views register by kind ("local" | "remote"); the engine publishes tracks by kind.
 * Tracks must be unpublished (set to null) before they are disposed.
 */
object VideoRouter {
  const val LOCAL = "local"
  const val REMOTE = "remote"

  private val sinks = mutableMapOf<String, MutableSet<VideoSink>>()
  private val tracks = mutableMapOf<String, VideoTrack?>()

  @Synchronized
  fun setTrack(kind: String, track: VideoTrack?) {
    val old = tracks[kind]
    if (old === track) return
    val viewSinks = sinks[kind].orEmpty()
    if (old != null) viewSinks.forEach { runCatching { old.removeSink(it) } }
    tracks[kind] = track
    if (track != null) viewSinks.forEach { runCatching { track.addSink(it) } }
  }

  @Synchronized
  fun attach(kind: String, sink: VideoSink) {
    if (sinks.getOrPut(kind) { mutableSetOf() }.add(sink)) {
      tracks[kind]?.let { runCatching { it.addSink(sink) } }
    }
  }

  @Synchronized
  fun detach(kind: String, sink: VideoSink) {
    if (sinks[kind]?.remove(sink) == true) {
      tracks[kind]?.let { runCatching { it.removeSink(sink) } }
    }
  }
}
