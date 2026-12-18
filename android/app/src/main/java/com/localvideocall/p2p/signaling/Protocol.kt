package com.localvideocall.p2p.signaling

import org.json.JSONObject

/**
 * Signaling messages exchanged over the Host's local TCP server.
 * Framing: one JSON object per line (UTF-8, '\n' terminated).
 */
object Msg {
  const val JOIN = "join"                 // client -> host {roomId, clientId, resume}
  const val JOIN_OK = "join_ok"           // host -> client {roomId}
  const val JOIN_REJECT = "join_reject"   // host -> client {reason: invalid_room | busy}
  const val CALL_REQUEST = "call_request" // client -> host
  const val CALL_ACCEPT = "call_accept"   // host -> client
  const val CALL_REJECT = "call_reject"   // host -> client {reason: rejected | busy | missed}
  const val OFFER = "offer"               // client -> host {sdp, iceRestart}
  const val ANSWER = "answer"             // host -> client {sdp}
  const val ICE = "ice"                   // both {candidate: {sdpMid, sdpMLineIndex, candidate}}
  const val MEDIA_STATE = "media_state"   // both {mic, camera}
  const val END = "end"                   // both {reason}
  const val PING = "ping"
  const val PONG = "pong"
  const val BYE = "bye"                   // graceful socket close

  fun of(type: String, block: JSONObject.() -> Unit = {}): JSONObject =
    JSONObject().put("type", type).apply(block)
}

const val DEFAULT_SIGNALING_PORT = 8765
const val NSD_SERVICE_TYPE = "_p2pcall._tcp."
