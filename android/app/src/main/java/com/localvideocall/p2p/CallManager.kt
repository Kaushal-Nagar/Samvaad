package com.localvideocall.p2p

import android.content.Context
import android.os.SystemClock
import android.util.Log
import com.localvideocall.p2p.media.CallAudioController
import com.localvideocall.p2p.media.WebRtcEngine
import com.localvideocall.p2p.signaling.Msg
import com.localvideocall.p2p.signaling.NsdHelper
import com.localvideocall.p2p.signaling.SignalingConnection
import com.localvideocall.p2p.signaling.SignalingServer
import com.localvideocall.p2p.system.CallForegroundService
import com.localvideocall.p2p.system.CallTonePlayer
import com.localvideocall.p2p.system.HostingService
import com.localvideocall.p2p.system.IncomingCallNotifier
import com.localvideocall.p2p.system.NetworkMonitor
import org.json.JSONObject
import org.webrtc.IceCandidate
import org.webrtc.PeerConnection
import org.webrtc.VideoTrack
import java.net.InetSocketAddress
import java.net.Socket
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Single owner of connection + call state. Every state change runs on one serial executor
 * ("p2p-call"), so signaling threads, WebRTC threads and JS calls never race each other.
 *
 * Roles: the Host runs [SignalingServer] and answers; the Client connects, rings and makes the
 * SDP offer (also for ICE restarts), so offer glare cannot happen.
 */
class CallManager private constructor(private val context: Context) {

  /**
   * Where events go. Set by the React module while a JS runtime is attached; null when the UI is
   * closed (the room keeps running in [com.localvideocall.p2p.system.HostingService]).
   */
  @Volatile var sink: ((type: String, payload: JSONObject) -> Unit)? = null

  /** Native UIs (IncomingCallActivity) observing call-state changes. */
  private val callStateWatchers = java.util.concurrent.CopyOnWriteArraySet<(String) -> Unit>()

  fun watchCallState(watcher: (String) -> Unit) = callStateWatchers.add(watcher)
  fun unwatchCallState(watcher: (String) -> Unit) = callStateWatchers.remove(watcher)
  val currentCallState: String get() = callState
  val currentPeerName: String get() = peerName ?: "Client"

  private fun emit(type: String, payload: JSONObject) {
    sink?.invoke(type, payload)
  }

  interface Reply {
    fun resolve(value: Any?)
    fun reject(code: String, message: String)
  }

  private enum class Role { NONE, HOST, CLIENT }

  private object Conn {
    const val IDLE = "idle"
    const val LISTENING = "listening"
    const val CONNECTING = "connecting"
    const val CONNECTED = "connected"
    const val RECONNECTING = "reconnecting"
    const val DISCONNECTED = "disconnected"
    const val FAILED = "failed"
  }

  private object Call {
    const val IDLE = "idle"
    const val OUTGOING = "outgoing"
    const val INCOMING = "incoming"
    const val CONNECTING = "connecting"
    const val ACTIVE = "active"
    const val RECONNECTING = "reconnecting"
    const val ENDED = "ended"
  }

  private val exec = Executors.newSingleThreadScheduledExecutor { Thread(it, "p2p-call") }
  private val ioExec = Executors.newCachedThreadPool { Thread(it, "p2p-connect") }

  private var role = Role.NONE
  private var connState = Conn.IDLE
  private var callState = Call.IDLE
  private var roomId = ""
  private var port = -1
  private var hostIp = ""
  private val clientId = UUID.randomUUID().toString()
  private var localName = "Device"
  private var peerName: String? = null

  private var server: SignalingServer? = null
  private var conn: SignalingConnection? = null

  private var userDisconnected = false
  private var reconnectAttempt = 0
  private var reconnectStartedAt = 0L
  private var reconnectFuture: ScheduledFuture<*>? = null
  private var hostPeerGrace: ScheduledFuture<*>? = null
  private var callTimeout: ScheduledFuture<*>? = null
  private var mediaGrace: ScheduledFuture<*>? = null
  private var iceRestartFuture: ScheduledFuture<*>? = null

  private var appInBackground = false
  private var foregroundServiceOn = false
  private var remoteMic = true
  private var remoteCamera = true
  private var micBeforeInterruption = true
  private var audioInterrupted = false

  private val engine = WebRtcEngine(context, object : WebRtcEngine.Listener {
    override fun onLocalIceCandidate(candidate: IceCandidate) = post {
      send(Msg.of(Msg.ICE) {
        put("candidate", JSONObject()
          .put("sdpMid", candidate.sdpMid)
          .put("sdpMLineIndex", candidate.sdpMLineIndex)
          .put("candidate", candidate.sdp))
      })
    }

    override fun onPeerConnectionState(state: PeerConnection.PeerConnectionState) = post {
      onMediaConnectionState(state)
    }

    override fun onIceConnectionState(state: PeerConnection.IceConnectionState) = post {
      emit("iceState", JSONObject().put("state", state.name.lowercase()))
    }

    override fun onRemoteVideoTrack(track: VideoTrack) = Unit
  })

  private val audio = CallAudioController(
    context,
    onInterruption = { interrupted -> post { onAudioInterruption(interrupted) } },
    onRoutesChanged = { routes -> emit("audioRoutes", routes) },
  )
  private val notifier = IncomingCallNotifier(context)
  private val tones = CallTonePlayer(context)
  private val network = NetworkMonitor(context) { available -> post { onWifiChanged(available) } }

  private val nsd = NsdHelper(context, object : NsdHelper.Listener {
    override fun onHostFound(host: NsdHelper.DiscoveredHost) = emit(
      "hostFound",
      JSONObject().put("serviceName", host.serviceName).put("ip", host.ip)
        .put("port", host.port).put("roomId", host.roomId).put("name", host.name),
    )

    override fun onHostLost(serviceName: String) =
      emit("hostLost", JSONObject().put("serviceName", serviceName))

    override fun onDiscoveryStateChanged(active: Boolean, error: String?) =
      emit("discoveryState", JSONObject().put("active", active).put("error", error ?: JSONObject.NULL))
  })

  init {
    network.start()
  }

  // ================================================================== Host

  fun startLocalServer(reply: Reply) = post {
    server?.let {
      if (it.isRunning) return@post reply.resolve(serverInfo().toString())
    }
    if (role == Role.CLIENT) disconnectInternal()
    roomId = generateRoomId()
    val s = SignalingServer(serverListener) { localName }
    port = try {
      s.start(roomId)
    } catch (e: Exception) {
      emit("serverState", JSONObject().put("state", "error").put("error", e.message))
      return@post reply.reject("SERVER_START_FAILED", e.message ?: "Unable to open server socket")
    }
    server = s
    nsd.register(port, roomId, localName)
    HostingService.start(context, roomId, localName)
    role = Role.HOST
    userDisconnected = false
    setConn(Conn.LISTENING)
    emit("serverState", serverInfo().put("state", "listening"))
    reply.resolve(serverInfo().toString())
  }

  fun stopLocalServer(reply: Reply) = post {
    stopServerInternal("host_stopped")
    reply.resolve(null)
  }

  private fun stopServerInternal(reason: String) {
    if (server == null) return
    if (callState != Call.IDLE) endCallInternal(reason, notifyPeer = true)
    hostPeerGrace?.cancel(false)
    server?.shutdown()
    server = null
    conn = null
    nsd.unregister()
    HostingService.stop(context)
    role = Role.NONE
    setConn(Conn.IDLE, reason)
    emit("serverState", JSONObject().put("state", "stopped"))
  }

  private fun serverInfo(): JSONObject = JSONObject()
    .put("roomId", roomId)
    .put("port", port)
    .put("ips", NetworkMonitor.localIpv4Addresses())

  private val serverListener = object : SignalingServer.Listener {
    override fun onPeerJoined(conn: SignalingConnection, resumed: Boolean, peerName: String) = post {
      hostPeerGrace?.cancel(false)
      this@CallManager.conn = conn
      this@CallManager.peerName = peerName
      setConn(Conn.CONNECTED, peer = conn.remoteAddress)
      if (!resumed && callState != Call.IDLE) {
        endCallInternal("peer_reset", notifyPeer = false)
      } else if (resumed && callState != Call.IDLE) {
        sendMediaState()
      }
    }

    override fun onPeerMessage(conn: SignalingConnection, msg: JSONObject) = post {
      if (conn === this@CallManager.conn) handleMessage(msg)
    }

    override fun onPeerLeft(conn: SignalingConnection, reason: String, graceful: Boolean) = post {
      if (conn !== this@CallManager.conn) return@post
      this@CallManager.conn = null
      if (graceful) {
        if (callState != Call.IDLE) endCallInternal("peer_left", notifyPeer = false)
        setConn(Conn.LISTENING, reason)
        return@post
      }
      // Unexpected drop: keep the room for the same client to come back.
      if (callState == Call.INCOMING || callState == Call.CONNECTING) {
        endCallInternal("peer_disconnected", notifyPeer = false)
      }
      setConn(Conn.RECONNECTING, reason)
      hostPeerGrace = schedule(PEER_GRACE_MS) {
        if (this@CallManager.conn == null && role == Role.HOST) {
          if (callState != Call.IDLE) endCallInternal("network_lost", notifyPeer = false)
          setConn(Conn.LISTENING, "peer_timeout")
        }
      }
    }

    override fun onServerError(message: String) = post { emitError("server_error", message) }
  }

  // ================================================================== Client

  fun startDiscovery() = post { nsd.startDiscovery() }

  fun stopDiscovery() = post { nsd.stopDiscovery() }

  fun connectToHost(ip: String, port: Int, roomId: String, reply: Reply) = post {
    if (role == Role.HOST) return@post reply.reject("INVALID_STATE", "This device is hosting a room")
    conn?.let {
      if (it.isOpen && hostIp == ip && this.port == port) return@post reply.resolve(null)
      it.closeGracefully("switch_host")
      conn = null
    }
    role = Role.CLIENT
    hostIp = ip.trim()
    this.port = port
    this.roomId = roomId.trim().uppercase()
    userDisconnected = false
    reconnectAttempt = 0
    reconnectFuture?.cancel(false)
    setConn(Conn.CONNECTING)
    openLink(resume = false) { ok, code, message ->
      if (ok) {
        reply.resolve(null)
      } else {
        role = Role.NONE
        setConn(Conn.FAILED, code)
        reply.reject(code, message)
      }
    }
  }

  fun disconnect(reply: Reply) = post {
    disconnectInternal()
    reply.resolve(null)
  }

  private fun disconnectInternal() {
    userDisconnected = true
    reconnectFuture?.cancel(false)
    if (callState != Call.IDLE) endCallInternal("local_hangup", notifyPeer = true)
    conn?.closeGracefully("client_left")
    conn = null
    role = Role.NONE
    setConn(Conn.IDLE)
  }

  /** Blocking connect happens on [ioExec]; the result is handled on the call executor. */
  private fun openLink(resume: Boolean, done: (Boolean, String, String) -> Unit) {
    val ip = hostIp
    val p = port
    ioExec.execute {
      val socket = Socket()
      try {
        socket.connect(InetSocketAddress(ip, p), CONNECT_TIMEOUT_MS)
      } catch (e: Exception) {
        runCatching { socket.close() }
        post { done(false, "CONNECT_FAILED", e.message ?: "Unable to reach host $ip:$p") }
        return@execute
      }
      post { attachClientLink(socket, resume, done) }
    }
  }

  private fun attachClientLink(socket: Socket, resume: Boolean, done: (Boolean, String, String) -> Unit) {
    if (userDisconnected || role != Role.CLIENT) {
      runCatching { socket.close() }
      return
    }
    var settled = false
    var joinTimeout: ScheduledFuture<*>? = null
    val link = SignalingConnection(socket, object : SignalingConnection.Listener {
      override fun onMessage(conn: SignalingConnection, msg: JSONObject) = post {
        if (!settled) {
          when (msg.optString("type")) {
            Msg.JOIN_OK -> {
              settled = true
              joinTimeout?.cancel(false)
              this@CallManager.conn = conn
              peerName = msg.optString("name").ifBlank { "Host" }
              onClientJoined(resume)
              done(true, "", "")
            }
            Msg.JOIN_REJECT -> {
              settled = true
              joinTimeout?.cancel(false)
              conn.closeSilently()
              val reason = msg.optString("reason", "rejected")
              done(false, "JOIN_REJECTED_${reason.uppercase()}", reason)
            }
          }
          return@post
        }
        if (conn === this@CallManager.conn) handleMessage(msg)
      }

      override fun onClosed(conn: SignalingConnection, reason: String, graceful: Boolean) = post {
        if (!settled) {
          settled = true
          joinTimeout?.cancel(false)
          done(false, "CONNECT_FAILED", reason)
          return@post
        }
        if (conn === this@CallManager.conn) onClientLinkLost(reason, graceful)
      }
    })
    link.start()
    link.send(Msg.of(Msg.JOIN) {
      put("roomId", roomId)
      put("clientId", clientId)
      put("resume", resume)
      put("name", localName)
    })
    joinTimeout = schedule(JOIN_TIMEOUT_MS) {
      if (!settled) {
        settled = true
        link.closeSilently()
        done(false, "JOIN_TIMEOUT", "Host did not answer the join request")
      }
    }
  }

  private fun onClientJoined(resume: Boolean) {
    reconnectAttempt = 0
    reconnectFuture?.cancel(false)
    setConn(Conn.CONNECTED, peer = hostIp)
    if (resume && callState != Call.IDLE && engine.hasPeerConnection) {
      sendMediaState()
      // The network path probably changed: renegotiate ICE.
      restartIce()
    }
  }

  private fun onClientLinkLost(reason: String, graceful: Boolean) {
    conn = null
    if (graceful || userDisconnected) {
      if (callState != Call.IDLE) endCallInternal("host_left", notifyPeer = false)
      role = Role.NONE
      setConn(Conn.DISCONNECTED, reason)
      return
    }
    if (callState == Call.OUTGOING || callState == Call.CONNECTING) {
      endCallInternal("peer_disconnected", notifyPeer = false)
    }
    reconnectStartedAt = SystemClock.elapsedRealtime()
    reconnectAttempt = 0
    scheduleReconnect(reason)
  }

  private fun scheduleReconnect(reason: String) {
    reconnectFuture?.cancel(false)
    if (SystemClock.elapsedRealtime() - reconnectStartedAt > RECONNECT_WINDOW_MS) {
      if (callState != Call.IDLE) endCallInternal("network_lost", notifyPeer = false)
      role = Role.NONE
      setConn(Conn.FAILED, "reconnect_timeout")
      return
    }
    val delay = minOf(1_000L shl reconnectAttempt.coerceAtMost(3), 8_000L)
    reconnectAttempt++
    setConn(Conn.RECONNECTING, reason)
    reconnectFuture = schedule(delay) { tryReconnect() }
  }

  private fun tryReconnect() {
    if (userDisconnected || role != Role.CLIENT || conn?.isOpen == true) return
    openLink(resume = true) { ok, code, message ->
      if (ok) return@openLink
      if (code.startsWith("JOIN_REJECTED")) {
        if (callState != Call.IDLE) endCallInternal("network_lost", notifyPeer = false)
        role = Role.NONE
        setConn(Conn.FAILED, code)
      } else {
        scheduleReconnect(message)
      }
    }
  }

  private fun onWifiChanged(available: Boolean) {
    emit("network", JSONObject().put("wifi", available))
    if (available && role == Role.CLIENT && connState == Conn.RECONNECTING) {
      reconnectFuture?.cancel(false)
      reconnectAttempt = 0
      reconnectFuture = schedule(500) { tryReconnect() }
    }
  }

  // ================================================================== Call control

  fun startVideoCall(reply: Reply) = post {
    if (role != Role.CLIENT || conn?.isOpen != true) {
      return@post reply.reject("NOT_CONNECTED", "Connect to a host first")
    }
    if (callState != Call.IDLE) return@post reply.reject("CALL_IN_PROGRESS", "A call is already in progress")
    try {
      engine.startLocalMedia()
      engine.setBackground(appInBackground)
    } catch (e: Exception) {
      engine.release()
      return@post reply.reject("MEDIA_ERROR", e.message ?: "Unable to open camera/microphone")
    }
    remoteMic = true
    remoteCamera = true
    setCall(Call.OUTGOING)
    send(Msg.of(Msg.CALL_REQUEST))
    emitMediaState()
    callTimeout = schedule(RING_TIMEOUT_MS) {
      if (callState == Call.OUTGOING) endCallInternal("no_answer", notifyPeer = true)
    }
    reply.resolve(null)
  }

  fun acceptCall(reply: Reply) = post {
    if (callState != Call.INCOMING) return@post reply.reject("NO_INCOMING_CALL", "There is no call to accept")
    callTimeout?.cancel(false)
    notifier.cancel()
    try {
      engine.startLocalMedia()
      engine.setBackground(appInBackground)
      engine.createPeerConnection()
    } catch (e: Exception) {
      send(Msg.of(Msg.CALL_REJECT) { put("reason", "media_error") })
      endCallInternal("media_error", notifyPeer = false)
      return@post reply.reject("MEDIA_ERROR", e.message ?: "Unable to open camera/microphone")
    }
    audio.start()
    setCall(Call.CONNECTING)
    send(Msg.of(Msg.CALL_ACCEPT))
    sendMediaState()
    emitMediaState()
    startConnectTimeout()
    reply.resolve(null)
  }

  fun rejectCall(reply: Reply) = post {
    if (callState != Call.INCOMING) return@post reply.reject("NO_INCOMING_CALL", "There is no call to reject")
    send(Msg.of(Msg.CALL_REJECT) { put("reason", "rejected") })
    endCallInternal("rejected_local", notifyPeer = false)
    reply.resolve(null)
  }

  fun endCall(reply: Reply) = post {
    if (callState != Call.IDLE) endCallInternal("local_hangup", notifyPeer = true)
    reply.resolve(null)
  }

  private fun handleMessage(msg: JSONObject) {
    when (msg.optString("type")) {
      Msg.CALL_REQUEST -> {
        if (role != Role.HOST) return
        if (callState != Call.IDLE) {
          send(Msg.of(Msg.CALL_REJECT) { put("reason", "busy") })
          return
        }
        remoteMic = true
        remoteCamera = true
        setCall(Call.INCOMING)
        val from = conn?.remoteAddress ?: "client"
        emit("incomingCall", JSONObject().put("from", from).put("roomId", roomId).put("peerName", peerName ?: "Client"))
        // App not in front (background, locked or UI closed) → system call UI + full-screen screen.
        if (appInBackground || sink == null) notifier.showIncoming(peerName ?: "Client", from)
        callTimeout = schedule(RING_TIMEOUT_MS) {
          if (callState == Call.INCOMING) {
            send(Msg.of(Msg.CALL_REJECT) { put("reason", "missed") })
            endCallInternal("missed", notifyPeer = false)
          }
        }
      }

      Msg.CALL_ACCEPT -> {
        if (role != Role.CLIENT || callState != Call.OUTGOING) return
        callTimeout?.cancel(false)
        try {
          engine.createPeerConnection()
        } catch (e: Exception) {
          return failCall("peer_connection_failed", e.message ?: "createPeerConnection failed")
        }
        audio.start()
        setCall(Call.CONNECTING)
        sendMediaState()
        startConnectTimeout()
        engine.createOffer(
          iceRestart = false,
          onReady = { sdp -> post { send(Msg.of(Msg.OFFER) { put("sdp", sdp.description) }) } },
          onError = { e -> post { failCall("offer_failed", e) } },
        )
      }

      Msg.CALL_REJECT -> {
        if (callState != Call.OUTGOING) return
        val reason = when (msg.optString("reason")) {
          "busy" -> "busy"
          "missed" -> "no_answer"
          else -> "rejected"
        }
        endCallInternal(reason, notifyPeer = false)
      }

      Msg.OFFER -> {
        if (role != Role.HOST || !engine.hasPeerConnection) return
        engine.handleRemoteOffer(
          msg.optString("sdp"),
          onAnswer = { answer -> post { send(Msg.of(Msg.ANSWER) { put("sdp", answer.description) }) } },
          onError = { e -> post { failCall("answer_failed", e) } },
        )
      }

      Msg.ANSWER -> {
        if (role != Role.CLIENT) return
        engine.handleRemoteAnswer(msg.optString("sdp")) { e -> post { failCall("answer_rejected", e) } }
      }

      Msg.ICE -> {
        val c = msg.optJSONObject("candidate") ?: return
        engine.addRemoteIceCandidate(
          IceCandidate(c.optString("sdpMid"), c.optInt("sdpMLineIndex"), c.optString("candidate")),
        )
      }

      Msg.MEDIA_STATE -> {
        remoteMic = msg.optBoolean("mic", true)
        remoteCamera = msg.optBoolean("camera", true)
        emitMediaState()
      }

      Msg.END -> {
        if (callState == Call.IDLE) return
        val reason = when (val r = msg.optString("reason")) {
          "", "local_hangup" -> "remote_hangup"
          "no_answer" -> "remote_cancelled"
          else -> r
        }
        endCallInternal(reason, notifyPeer = false)
      }
    }
  }

  private fun onMediaConnectionState(state: PeerConnection.PeerConnectionState) {
    emit("peerConnectionState", JSONObject().put("state", state.name.lowercase()))
    when (state) {
      PeerConnection.PeerConnectionState.CONNECTED -> {
        mediaGrace?.cancel(false)
        iceRestartFuture?.cancel(false)
        if (callState == Call.CONNECTING || callState == Call.RECONNECTING) {
          callTimeout?.cancel(false)
          setCall(Call.ACTIVE)
          if (!foregroundServiceOn) {
            CallForegroundService.start(context, "Connected to ${conn?.remoteAddress ?: hostIp}")
            foregroundServiceOn = true
          }
        }
      }

      PeerConnection.PeerConnectionState.DISCONNECTED -> {
        if (callState != Call.ACTIVE) return
        setCall(Call.RECONNECTING, "media_disconnected")
        startMediaGrace()
        if (role == Role.CLIENT) {
          iceRestartFuture = schedule(ICE_RESTART_DELAY_MS) {
            if (callState == Call.RECONNECTING && conn?.isOpen == true) restartIce()
          }
        }
      }

      PeerConnection.PeerConnectionState.FAILED -> {
        if (callState == Call.IDLE || callState == Call.OUTGOING || callState == Call.INCOMING) return
        if (callState != Call.RECONNECTING) {
          setCall(Call.RECONNECTING, "media_failed")
          startMediaGrace()
        }
        if (role == Role.CLIENT && conn?.isOpen == true) restartIce()
      }

      else -> Unit
    }
  }

  private fun restartIce() {
    if (!engine.hasPeerConnection) return
    engine.createOffer(
      iceRestart = true,
      onReady = { sdp ->
        post {
          send(Msg.of(Msg.OFFER) {
            put("sdp", sdp.description)
            put("iceRestart", true)
          })
        }
      },
      onError = { e -> post { emitError("ice_restart_failed", e) } },
    )
  }

  private fun startMediaGrace() {
    if (mediaGrace?.isDone == false) return
    mediaGrace = schedule(MEDIA_GRACE_MS) {
      if (callState == Call.RECONNECTING) endCallInternal("network_lost", notifyPeer = true)
    }
  }

  private fun startConnectTimeout() {
    callTimeout?.cancel(false)
    callTimeout = schedule(MEDIA_CONNECT_TIMEOUT_MS) {
      if (callState == Call.CONNECTING) failCall("connect_timeout", "Media connection timed out")
    }
  }

  private fun failCall(code: String, message: String) {
    emitError(code, message)
    endCallInternal("error", notifyPeer = true)
  }

  /** The one place where a call's resources are released. */
  private fun endCallInternal(reason: String, notifyPeer: Boolean) {
    if (callState == Call.IDLE) return
    if (notifyPeer) send(Msg.of(Msg.END) { put("reason", reason) })
    callTimeout?.cancel(false)
    mediaGrace?.cancel(false)
    iceRestartFuture?.cancel(false)
    notifier.cancel()
    tones.stop()
    engine.release()
    audio.stop()
    if (foregroundServiceOn) {
      CallForegroundService.stop(context)
      foregroundServiceOn = false
    }
    remoteMic = true
    remoteCamera = true
    audioInterrupted = false
    callState = Call.IDLE
    callStateWatchers.forEach { runCatching { it(Call.IDLE) } }
    emit("callState", JSONObject().put("state", Call.ENDED).put("reason", reason).put("role", roleName()))
  }

  // ================================================================== Media controls

  fun toggleMicrophone(reply: Reply) = post {
    if (!engine.hasLocalMedia) return@post reply.reject("NO_MEDIA", "No active media")
    engine.setMicEnabled(!engine.micEnabled)
    sendMediaState()
    emitMediaState()
    reply.resolve(engine.micEnabled)
  }

  fun toggleCamera(reply: Reply) = post {
    if (!engine.hasLocalMedia) return@post reply.reject("NO_MEDIA", "No active media")
    engine.setCameraEnabled(!engine.cameraEnabled)
    sendMediaState()
    emitMediaState()
    reply.resolve(engine.cameraEnabled)
  }

  fun switchCamera(reply: Reply) = post {
    if (!engine.hasLocalMedia) return@post reply.reject("NO_MEDIA", "No active media")
    engine.switchCamera { front ->
      post {
        emitMediaState()
        reply.resolve(front)
      }
    }
  }

  fun setAudioRoute(route: String, reply: Reply) = post {
    if (callState == Call.IDLE) return@post reply.reject("NO_CALL", "No active call")
    if (audio.select(route)) reply.resolve(null) else reply.reject("ROUTE_UNAVAILABLE", "$route is not available")
  }

  fun setDeviceName(name: String) = post {
    val clean = name.trim().take(48).ifBlank { "Device" }
    if (clean == localName) return@post
    localName = clean
    // Re-advertise so nearby clients see the new name.
    if (role == Role.HOST && server != null) nsd.register(port, roomId, localName)
  }

  fun setAppInBackground(background: Boolean) = post {
    appInBackground = background
    if (!background) notifier.cancel()
    if (engine.hasLocalMedia) {
      engine.setBackground(background)
      sendMediaState()
      emitMediaState()
    }
  }

  private fun onAudioInterruption(interrupted: Boolean) {
    if (!engine.hasLocalMedia || interrupted == audioInterrupted) return
    audioInterrupted = interrupted
    if (interrupted) {
      micBeforeInterruption = engine.micEnabled
      engine.setMicEnabled(false)
    } else {
      engine.setMicEnabled(micBeforeInterruption)
    }
    emit("audioInterruption", JSONObject().put("interrupted", interrupted))
    sendMediaState()
    emitMediaState()
  }

  private fun sendMediaState() {
    send(Msg.of(Msg.MEDIA_STATE) {
      put("mic", engine.micEnabled)
      put("camera", engine.isSendingVideo)
    })
  }

  private fun emitMediaState() {
    emit("mediaState", JSONObject()
      .put("local", JSONObject()
        .put("mic", engine.micEnabled)
        .put("camera", engine.cameraEnabled)
        .put("sendingVideo", engine.isSendingVideo)
        .put("frontCamera", engine.isFrontCamera))
      .put("remote", JSONObject().put("mic", remoteMic).put("camera", remoteCamera)))
  }

  // ================================================================== Info / lifecycle

  fun getLocalIpAddresses(reply: Reply) = post { reply.resolve(NetworkMonitor.localIpv4Addresses().toString()) }

  fun getState(reply: Reply) = post {
    reply.resolve(
      JSONObject()
        .put("role", roleName())
        .put("connectionState", connState)
        .put("callState", callState)
        .put("roomId", roomId)
        .put("port", port)
        .put("hostIp", hostIp)
        .put("peer", conn?.remoteAddress ?: JSONObject.NULL)
        .put("peerName", peerName ?: JSONObject.NULL)
        .put("ips", NetworkMonitor.localIpv4Addresses())
        .toString(),
    )
  }

  // ================================================================== system UI entry points

  private val noopReply = object : Reply {
    override fun resolve(value: Any?) = Unit
    override fun reject(code: String, message: String) {
      Log.w(TAG, "system action failed: $code $message")
    }
  }

  /** Answer tapped in the call notification / IncomingCallActivity (MainActivity is in front). */
  fun acceptFromSystemUi() = acceptCall(noopReply)

  fun rejectFromSystemUi() = rejectCall(noopReply)

  fun stopHostingFromSystemUi() = stopLocalServer(noopReply)

  /**
   * The React instance went away (reload / UI destroyed). The manager is process-wide: if a room
   * or call is running it keeps going (HostingService keeps the process alive); otherwise idle.
   */
  fun detachSink(owner: Any) {
    if (sinkOwner === owner) {
      sink = null
      sinkOwner = null
    }
  }

  fun attachSink(owner: Any, newSink: (String, JSONObject) -> Unit) {
    sinkOwner = owner
    sink = newSink
  }

  @Volatile private var sinkOwner: Any? = null

  /** Full teardown (not used on UI close; kept for tests / explicit exit). */
  fun shutdown() {
    post {
      if (role == Role.HOST) stopServerInternal("shutdown") else if (role == Role.CLIENT) disconnectInternal()
      if (callState != Call.IDLE) endCallInternal("shutdown", notifyPeer = true)
      nsd.shutdown()
      network.stop()
    }
    exec.shutdown()
    ioExec.shutdown()
  }

  // ================================================================== helpers

  private fun send(msg: JSONObject) {
    conn?.send(msg)
  }

  private fun setConn(state: String, reason: String? = null, peer: String? = null) {
    connState = state
    emit("connectionState", JSONObject()
      .put("state", state)
      .put("role", roleName())
      .put("roomId", roomId)
      .put("reason", reason ?: JSONObject.NULL)
      .put("peer", peer ?: JSONObject.NULL)
      .put("peerName", peerName ?: JSONObject.NULL)
      .put("attempt", reconnectAttempt))
  }

  private fun setCall(state: String, reason: String? = null) {
    callState = state
    callStateWatchers.forEach { runCatching { it(state) } }
    // Own ringtone on the callee, ringback on the caller; silence for every other state.
    when (state) {
      Call.INCOMING -> tones.startRingtone()
      Call.OUTGOING -> tones.startRingback()
      else -> tones.stop()
    }
    emit("callState", JSONObject()
      .put("state", state)
      .put("reason", reason ?: JSONObject.NULL)
      .put("role", roleName()))
  }

  private fun emitError(code: String, message: String) {
    Log.w(TAG, "$code: $message")
    emit("error", JSONObject().put("code", code).put("message", message))
  }

  private fun roleName() = role.name.lowercase()

  private fun post(block: () -> Unit) {
    if (exec.isShutdown) return
    try {
      exec.execute {
        try {
          block()
        } catch (t: Throwable) {
          Log.e(TAG, "Unhandled error", t)
          emitError("internal", t.message ?: t.toString())
        }
      }
    } catch (_: Exception) {
      // executor shutting down
    }
  }

  private fun schedule(delayMs: Long, block: () -> Unit): ScheduledFuture<*>? =
    if (exec.isShutdown) {
      null
    } else {
      try {
        exec.schedule({
          try {
            block()
          } catch (t: Throwable) {
            Log.e(TAG, "Unhandled timer error", t)
          }
        }, delayMs, TimeUnit.MILLISECONDS)
      } catch (_: Exception) {
        null
      }
    }

  private fun generateRoomId(): String {
    val alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    val rnd = SecureRandom()
    return (1..6).map { alphabet[rnd.nextInt(alphabet.length)] }.joinToString("")
  }

  companion object {
    private const val TAG = "P2P/CallManager"

    @Volatile private var instance: CallManager? = null

    /** Process-wide instance shared by the React module, services and system call UI. */
    fun get(context: Context): CallManager =
      instance ?: synchronized(this) {
        instance ?: CallManager(context.applicationContext).also { instance = it }
      }
    private const val CONNECT_TIMEOUT_MS = 5_000
    private const val JOIN_TIMEOUT_MS = 5_000L
    private const val RING_TIMEOUT_MS = 30_000L
    private const val MEDIA_CONNECT_TIMEOUT_MS = 20_000L
    private const val MEDIA_GRACE_MS = 20_000L
    private const val ICE_RESTART_DELAY_MS = 2_000L
    private const val PEER_GRACE_MS = 30_000L
    private const val RECONNECT_WINDOW_MS = 60_000L
  }
}
