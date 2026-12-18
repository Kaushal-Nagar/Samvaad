package com.localvideocall.p2p.signaling

import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * One TCP signaling link (used by both Host and Client).
 *
 * - Reader thread parses newline-delimited JSON.
 * - Single writer thread keeps sends ordered and off the caller's thread.
 * - Heartbeat: ping every [PING_INTERVAL_MS]; link is declared dead when nothing was
 *   received for [DEAD_AFTER_MS]. TCP alone does not notice a Wi-Fi drop quickly.
 */
class SignalingConnection(
  private val socket: Socket,
  private val listener: Listener,
) {
  interface Listener {
    fun onMessage(conn: SignalingConnection, msg: JSONObject)
    /** @param graceful true when the peer said "bye" or we closed on purpose. */
    fun onClosed(conn: SignalingConnection, reason: String, graceful: Boolean)
  }

  val remoteAddress: String = socket.inetAddress?.hostAddress ?: "unknown"

  private val closed = AtomicBoolean(false)
  @Volatile private var byeReceived = false
  @Volatile private var lastSeen = SystemClock.elapsedRealtime()

  private val writerExec = Executors.newSingleThreadExecutor { Thread(it, "sig-writer") }
  private val heartbeat: ScheduledExecutorService =
    Executors.newSingleThreadScheduledExecutor { Thread(it, "sig-heartbeat") }
  private val writer = BufferedWriter(OutputStreamWriter(socket.getOutputStream(), Charsets.UTF_8))

  val isOpen: Boolean get() = !closed.get()

  fun start() {
    socket.tcpNoDelay = true
    socket.keepAlive = true
    Thread({ readLoop() }, "sig-reader").start()
    heartbeat.scheduleWithFixedDelay({
      val silentFor = SystemClock.elapsedRealtime() - lastSeen
      if (silentFor > DEAD_AFTER_MS) {
        close("heartbeat_timeout", graceful = false)
      } else {
        send(Msg.of(Msg.PING))
      }
    }, PING_INTERVAL_MS, PING_INTERVAL_MS, TimeUnit.MILLISECONDS)
  }

  private fun readLoop() {
    try {
      val reader = BufferedReader(InputStreamReader(socket.getInputStream(), Charsets.UTF_8))
      while (!closed.get()) {
        val line = reader.readLine() ?: break
        lastSeen = SystemClock.elapsedRealtime()
        if (line.isBlank()) continue
        val msg = try {
          JSONObject(line)
        } catch (e: Exception) {
          Log.w(TAG, "Dropping malformed frame from $remoteAddress")
          continue
        }
        when (msg.optString("type")) {
          Msg.PING -> send(Msg.of(Msg.PONG))
          Msg.PONG -> Unit
          Msg.BYE -> {
            byeReceived = true
            close("peer_bye", graceful = true)
          }
          else -> listener.onMessage(this, msg)
        }
      }
      close("peer_closed", graceful = byeReceived)
    } catch (e: Exception) {
      close("io_error: ${e.message}", graceful = byeReceived)
    }
  }

  fun send(msg: JSONObject) {
    if (closed.get()) return
    try {
      writerExec.execute {
        try {
          writer.write(msg.toString())
          writer.write("\n")
          writer.flush()
        } catch (e: Exception) {
          close("write_failed", graceful = false)
        }
      }
    } catch (_: Exception) {
      // executor already shut down
    }
  }

  /** Tell the peer we are leaving on purpose, then close. */
  fun closeGracefully(reason: String = "local_closed") {
    if (closed.get()) return
    try {
      writerExec.execute {
        try {
          writer.write(Msg.of(Msg.BYE).toString())
          writer.write("\n")
          writer.flush()
        } catch (_: Exception) {
        }
        close(reason, graceful = true)
      }
    } catch (_: Exception) {
      close(reason, graceful = true)
    }
  }

  /** Close without notifying the listener (used when a newer link replaces this one). */
  fun closeSilently() {
    if (!closed.compareAndSet(false, true)) return
    teardown()
  }

  fun close(reason: String, graceful: Boolean) {
    if (!closed.compareAndSet(false, true)) return
    teardown()
    listener.onClosed(this, reason, graceful || byeReceived)
  }

  private fun teardown() {
    heartbeat.shutdownNow()
    writerExec.shutdown()
    try {
      socket.close()
    } catch (_: Exception) {
    }
  }

  companion object {
    private const val TAG = "P2P/SignalingConn"
    const val PING_INTERVAL_MS = 3_000L
    const val DEAD_AFTER_MS = 10_000L
  }
}
