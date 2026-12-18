package com.localvideocall.p2p.signaling

import android.util.Log
import org.json.JSONObject
import java.net.BindException
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Host-side signaling server: a plain TCP [ServerSocket] that admits exactly one Client
 * into the room. A second Client is rejected with `busy`, unless it presents the same
 * clientId as the current peer (that is the same phone reconnecting after a network drop).
 */
class SignalingServer(
  private val listener: Listener,
  /** This device's display name, sent back in join_ok. */
  private val localName: () -> String,
) {

  interface Listener {
    fun onPeerJoined(conn: SignalingConnection, resumed: Boolean, peerName: String)
    fun onPeerMessage(conn: SignalingConnection, msg: JSONObject)
    fun onPeerLeft(conn: SignalingConnection, reason: String, graceful: Boolean)
    fun onServerError(message: String)
  }

  @Volatile private var serverSocket: ServerSocket? = null
  @Volatile private var peer: SignalingConnection? = null
  @Volatile private var peerClientId: String? = null
  @Volatile var roomId: String = ""
    private set
  val port: Int get() = serverSocket?.localPort ?: -1
  val isRunning: Boolean get() = serverSocket?.isClosed == false

  private val timers = Executors.newSingleThreadScheduledExecutor { Thread(it, "sig-server-timer") }

  /** @return bound port */
  fun start(roomId: String, preferredPort: Int = DEFAULT_SIGNALING_PORT): Int {
    this.roomId = roomId
    val ss = try {
      ServerSocket().apply {
        reuseAddress = true
        bind(InetSocketAddress(preferredPort))
      }
    } catch (e: BindException) {
      Log.w(TAG, "Port $preferredPort busy, using an ephemeral port")
      ServerSocket(0)
    }
    serverSocket = ss
    Thread({ acceptLoop(ss) }, "sig-accept").start()
    return ss.localPort
  }

  private fun acceptLoop(ss: ServerSocket) {
    while (!ss.isClosed) {
      val socket: Socket = try {
        ss.accept()
      } catch (e: Exception) {
        if (!ss.isClosed) listener.onServerError("accept failed: ${e.message}")
        break
      }
      handshake(socket)
    }
  }

  private fun handshake(socket: Socket) {
    var joined = false
    lateinit var conn: SignalingConnection
    conn = SignalingConnection(socket, object : SignalingConnection.Listener {
      override fun onMessage(conn: SignalingConnection, msg: JSONObject) {
        if (!joined) {
          if (msg.optString("type") != Msg.JOIN) return
          joined = admit(conn, msg)
        } else {
          listener.onPeerMessage(conn, msg)
        }
      }

      override fun onClosed(conn: SignalingConnection, reason: String, graceful: Boolean) {
        if (joined && peer === conn) {
          peer = null
          listener.onPeerLeft(conn, reason, graceful)
        }
      }
    })
    conn.start()
    // Drop sockets that never introduce themselves.
    timers.schedule({ if (!joined) conn.closeSilently() }, JOIN_TIMEOUT_MS, TimeUnit.MILLISECONDS)
  }

  @Synchronized
  private fun admit(conn: SignalingConnection, msg: JSONObject): Boolean {
    val requestedRoom = msg.optString("roomId")
    val clientId = msg.optString("clientId")
    if (!requestedRoom.equals(roomId, ignoreCase = true)) {
      conn.send(Msg.of(Msg.JOIN_REJECT) { put("reason", "invalid_room") })
      conn.closeGracefully("invalid_room")
      return false
    }
    val current = peer
    if (current != null && current.isOpen) {
      if (clientId.isNotEmpty() && clientId == peerClientId) {
        // Same device came back before our heartbeat noticed the old link died.
        current.closeSilently()
      } else {
        conn.send(Msg.of(Msg.JOIN_REJECT) { put("reason", "busy") })
        conn.closeGracefully("busy")
        return false
      }
    }
    val resumed = msg.optBoolean("resume") && clientId == peerClientId
    peer = conn
    peerClientId = clientId
    conn.send(Msg.of(Msg.JOIN_OK) {
      put("roomId", roomId)
      put("name", localName())
    })
    listener.onPeerJoined(conn, resumed, msg.optString("name").ifBlank { "Client" })
    return true
  }

  fun stop() {
    peer?.closeGracefully("host_stopped")
    peer = null
    peerClientId = null
    try {
      serverSocket?.close()
    } catch (_: Exception) {
    }
    serverSocket = null
  }

  fun shutdown() {
    stop()
    timers.shutdownNow()
  }

  companion object {
    private const val TAG = "P2P/SignalingServer"
    private const val JOIN_TIMEOUT_MS = 5_000L
  }
}
