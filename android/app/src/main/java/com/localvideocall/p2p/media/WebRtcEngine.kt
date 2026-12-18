package com.localvideocall.p2p.media

import android.content.Context
import android.util.Log
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera1Enumerator
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraEnumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.AudioDeviceModule
import org.webrtc.audio.JavaAudioDeviceModule

/**
 * Thin owner of every WebRTC object for one call.
 *
 * Threading: callers (CallManager) invoke methods from one serial executor.
 * WebRTC callbacks arrive on WebRTC's own threads and are forwarded through [Listener];
 * the CallManager re-posts them onto its executor.
 *
 * ICE: no STUN/TURN servers are configured, so only host candidates (LAN IPs) are gathered.
 */
class WebRtcEngine(private val context: Context, private val listener: Listener) {

  interface Listener {
    fun onLocalIceCandidate(candidate: IceCandidate)
    fun onPeerConnectionState(state: PeerConnection.PeerConnectionState)
    fun onIceConnectionState(state: PeerConnection.IceConnectionState)
    fun onRemoteVideoTrack(track: VideoTrack)
  }

  private var factory: PeerConnectionFactory? = null
  private var audioDeviceModule: AudioDeviceModule? = null
  private var peerConnection: PeerConnection? = null

  private var capturer: CameraVideoCapturer? = null
  private var surfaceTextureHelper: SurfaceTextureHelper? = null
  private var videoSource: VideoSource? = null
  private var audioSource: AudioSource? = null
  private var localVideo: VideoTrack? = null
  private var localAudio: AudioTrack? = null

  // Remote ICE candidates that arrive before the remote description is applied.
  // Guarded by its own monitor; NO PeerConnection call may be made while holding it, because
  // PeerConnection methods block on WebRTC's signaling thread, which also drains this queue.
  private val pendingRemoteIce = mutableListOf<IceCandidate>()
  private var remoteDescriptionApplied = false
  private var capturing = false

  var isFrontCamera = true
    private set
  var micEnabled = true
    private set
  var cameraEnabled = true
    private set
  private var pausedForBackground = false

  val hasLocalMedia: Boolean get() = localVideo != null
  val hasPeerConnection: Boolean get() = peerConnection != null

  // ---------------------------------------------------------------- local media

  fun startLocalMedia() {
    if (localVideo != null) return
    initGlobalsOnce(context)
    val egl = EglProvider.eglBase
    val adm = JavaAudioDeviceModule.builder(context)
      .setUseHardwareAcousticEchoCanceler(true)
      .setUseHardwareNoiseSuppressor(true)
      .createAudioDeviceModule()
    audioDeviceModule = adm
    val options = PeerConnectionFactory.Options().apply {
      // WebRTC's Android NetworkMonitor only knows ConnectivityManager networks, so a phone that
      // *is* the hotspot never offers its AP interface (ap0/swlan0) as a candidate. Disabling it
      // makes WebRTC enumerate every interface (getifaddrs). Cellular is ignored: LAN-only calls.
      disableNetworkMonitor = true
      networkIgnoreMask = PeerConnectionFactory.Options.ADAPTER_TYPE_CELLULAR
    }
    val f = PeerConnectionFactory.builder()
      .setOptions(options)
      .setAudioDeviceModule(adm)
      .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
      .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
      .createPeerConnectionFactory()
    factory = f

    val cam = createCapturer(front = true) ?: throw IllegalStateException("No camera available")
    capturer = cam
    surfaceTextureHelper = SurfaceTextureHelper.create("CaptureThread", egl.eglBaseContext)
    val vs = f.createVideoSource(cam.isScreencast)
    videoSource = vs
    cam.initialize(surfaceTextureHelper, context, vs.capturerObserver)
    startCapture()

    localVideo = f.createVideoTrack("video0", vs)
    val audioConstraints = MediaConstraints().apply {
      mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
      mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
    }
    audioSource = f.createAudioSource(audioConstraints)
    localAudio = f.createAudioTrack("audio0", audioSource)
    micEnabled = true
    cameraEnabled = true
    pausedForBackground = false
    VideoRouter.setTrack(VideoRouter.LOCAL, localVideo)
  }

  private fun createCapturer(front: Boolean): CameraVideoCapturer? {
    val enumerator: CameraEnumerator =
      if (Camera2Enumerator.isSupported(context)) Camera2Enumerator(context) else Camera1Enumerator(true)
    val names = enumerator.deviceNames
    val preferred = names.firstOrNull { enumerator.isFrontFacing(it) == front } ?: names.firstOrNull()
    isFrontCamera = preferred?.let { enumerator.isFrontFacing(it) } ?: front
    return preferred?.let { enumerator.createCapturer(it, null) }
  }

  private fun startCapture() {
    if (capturing) return
    capturer?.startCapture(CAPTURE_WIDTH, CAPTURE_HEIGHT, CAPTURE_FPS)
    capturing = true
  }

  private fun stopCapture() {
    if (!capturing) return
    try {
      capturer?.stopCapture()
    } catch (e: InterruptedException) {
      Thread.currentThread().interrupt()
    }
    capturing = false
  }

  fun switchCamera(done: (Boolean) -> Unit) {
    val cam = capturer ?: return done(isFrontCamera)
    cam.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
      override fun onCameraSwitchDone(isFront: Boolean) {
        isFrontCamera = isFront
        done(isFront)
      }

      override fun onCameraSwitchError(error: String?) {
        Log.w(TAG, "switchCamera failed: $error")
        done(isFrontCamera)
      }
    })
  }

  fun setMicEnabled(enabled: Boolean) {
    micEnabled = enabled
    localAudio?.setEnabled(enabled)
  }

  /** Turning the camera off also stops capture so the camera hardware is released. */
  fun setCameraEnabled(enabled: Boolean) {
    cameraEnabled = enabled
    localVideo?.setEnabled(enabled)
    if (enabled && !pausedForBackground) startCapture() else stopCapture()
  }

  /** Background apps may not use the camera: pause capture, keep audio flowing. */
  fun setBackground(background: Boolean) {
    pausedForBackground = background
    if (localVideo == null) return
    if (background) {
      stopCapture()
      localVideo?.setEnabled(false)
    } else if (cameraEnabled) {
      localVideo?.setEnabled(true)
      startCapture()
    }
  }

  /** Effective camera state as the peer sees it. */
  val isSendingVideo: Boolean get() = cameraEnabled && !pausedForBackground

  // ---------------------------------------------------------------- peer connection

  fun createPeerConnection() {
    if (peerConnection != null) return
    val f = factory ?: throw IllegalStateException("Local media not started")
    val config = PeerConnection.RTCConfiguration(emptyList()).apply {
      sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
      bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
      rtcpMuxPolicy = PeerConnection.RtcpMuxPolicy.REQUIRE
      continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
      tcpCandidatePolicy = PeerConnection.TcpCandidatePolicy.ENABLED
    }
    val pc = f.createPeerConnection(config, pcObserver)
      ?: throw IllegalStateException("createPeerConnection returned null")
    localAudio?.let { pc.addTrack(it, listOf(STREAM_ID)) }
    localVideo?.let { pc.addTrack(it, listOf(STREAM_ID)) }
    peerConnection = pc
  }

  fun createOffer(iceRestart: Boolean, onReady: (SessionDescription) -> Unit, onError: (String) -> Unit) {
    val pc = peerConnection ?: return onError("no_peer_connection")
    val constraints = MediaConstraints().apply {
      mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
      mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
      if (iceRestart) mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true"))
    }
    pc.createOffer(object : SdpAdapter("createOffer", onError) {
      override fun onCreateSuccess(sdp: SessionDescription) {
        pc.setLocalDescription(object : SdpAdapter("setLocal(offer)", onError) {
          override fun onSetSuccess() = onReady(sdp)
        }, sdp)
      }
    }, constraints)
  }

  fun handleRemoteOffer(sdp: String, onAnswer: (SessionDescription) -> Unit, onError: (String) -> Unit) {
    val pc = peerConnection ?: return onError("no_peer_connection")
    val offer = SessionDescription(SessionDescription.Type.OFFER, sdp)
    pc.setRemoteDescription(object : SdpAdapter("setRemote(offer)", onError) {
      override fun onSetSuccess() {
        drainPendingIce()
        pc.createAnswer(object : SdpAdapter("createAnswer", onError) {
          override fun onCreateSuccess(answer: SessionDescription) {
            pc.setLocalDescription(object : SdpAdapter("setLocal(answer)", onError) {
              override fun onSetSuccess() = onAnswer(answer)
            }, answer)
          }
        }, MediaConstraints())
      }
    }, offer)
  }

  fun handleRemoteAnswer(sdp: String, onError: (String) -> Unit) {
    val pc = peerConnection ?: return onError("no_peer_connection")
    val answer = SessionDescription(SessionDescription.Type.ANSWER, sdp)
    pc.setRemoteDescription(object : SdpAdapter("setRemote(answer)", onError) {
      override fun onSetSuccess() = drainPendingIce()
    }, answer)
  }

  fun addRemoteIceCandidate(candidate: IceCandidate) {
    val pc = peerConnection ?: return
    val addNow = synchronized(pendingRemoteIce) {
      if (!remoteDescriptionApplied) pendingRemoteIce.add(candidate)
      remoteDescriptionApplied
    }
    if (addNow) pc.addIceCandidate(candidate)
  }

  private fun drainPendingIce() {
    val pc = peerConnection ?: return
    val queued = synchronized(pendingRemoteIce) {
      remoteDescriptionApplied = true
      pendingRemoteIce.toList().also { pendingRemoteIce.clear() }
    }
    queued.forEach { pc.addIceCandidate(it) }
  }

  // ---------------------------------------------------------------- teardown

  fun closePeerConnection() {
    VideoRouter.setTrack(VideoRouter.REMOTE, null)
    peerConnection?.let {
      runCatching { it.close() }
      runCatching { it.dispose() }
    }
    peerConnection = null
    synchronized(pendingRemoteIce) {
      pendingRemoteIce.clear()
      remoteDescriptionApplied = false
    }
  }

  /** Releases camera, microphone, codecs and the factory. Safe to call twice. */
  fun release() {
    closePeerConnection()
    VideoRouter.setTrack(VideoRouter.LOCAL, null)
    stopCapture()
    runCatching { capturer?.dispose() }
    capturer = null
    runCatching { localVideo?.dispose() }
    localVideo = null
    runCatching { localAudio?.dispose() }
    localAudio = null
    runCatching { videoSource?.dispose() }
    videoSource = null
    runCatching { audioSource?.dispose() }
    audioSource = null
    runCatching { surfaceTextureHelper?.dispose() }
    surfaceTextureHelper = null
    runCatching { factory?.dispose() }
    factory = null
    runCatching { audioDeviceModule?.release() }
    audioDeviceModule = null
    pausedForBackground = false
  }

  // ---------------------------------------------------------------- observers

  private val pcObserver = object : PeerConnection.Observer {
    override fun onIceCandidate(candidate: IceCandidate) = listener.onLocalIceCandidate(candidate)
    override fun onConnectionChange(newState: PeerConnection.PeerConnectionState) =
      listener.onPeerConnectionState(newState)
    override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) =
      listener.onIceConnectionState(state)
    override fun onTrack(transceiver: RtpTransceiver) {
      val track = transceiver.receiver.track()
      if (track is VideoTrack) {
        VideoRouter.setTrack(VideoRouter.REMOTE, track)
        listener.onRemoteVideoTrack(track)
      }
    }
    override fun onSignalingChange(state: PeerConnection.SignalingState) = Unit
    override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
    override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) = Unit
    override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) = Unit
    override fun onAddStream(stream: MediaStream) = Unit
    override fun onRemoveStream(stream: MediaStream) = Unit
    override fun onDataChannel(channel: DataChannel) = Unit
    override fun onRenegotiationNeeded() = Unit
    override fun onAddTrack(receiver: RtpReceiver, streams: Array<out MediaStream>) = Unit
  }

  private open class SdpAdapter(private val op: String, private val onError: (String) -> Unit) : SdpObserver {
    override fun onCreateSuccess(sdp: SessionDescription) = Unit
    override fun onSetSuccess() = Unit
    override fun onCreateFailure(error: String?) = onError("$op: $error")
    override fun onSetFailure(error: String?) = onError("$op: $error")
  }

  companion object {
    private const val TAG = "P2P/WebRtcEngine"
    private const val STREAM_ID = "p2p-stream"
    private const val CAPTURE_WIDTH = 1280
    private const val CAPTURE_HEIGHT = 720
    private const val CAPTURE_FPS = 30

    @Volatile private var globalsReady = false

    fun initGlobalsOnce(context: Context) {
      if (globalsReady) return
      synchronized(this) {
        if (globalsReady) return
        PeerConnectionFactory.initialize(
          PeerConnectionFactory.InitializationOptions.builder(context.applicationContext)
            .createInitializationOptions(),
        )
        globalsReady = true
      }
    }
  }
}
