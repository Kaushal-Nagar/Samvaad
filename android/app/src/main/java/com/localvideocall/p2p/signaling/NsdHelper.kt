package com.localvideocall.p2p.signaling

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.util.Log
import java.net.Inet4Address
import java.util.ArrayDeque

/**
 * Android NSD (mDNS / DNS-SD) wrapper.
 * Host registers `_p2pcall._tcp` with a `roomId` TXT attribute; Client browses and resolves.
 */
class NsdHelper(context: Context, private val listener: Listener) {

  data class DiscoveredHost(
    val serviceName: String,
    val ip: String,
    val port: Int,
    val roomId: String,
    val name: String,
  )

  interface Listener {
    fun onHostFound(host: DiscoveredHost)
    fun onHostLost(serviceName: String)
    fun onDiscoveryStateChanged(active: Boolean, error: String?)
  }

  private val nsd = context.getSystemService(Context.NSD_SERVICE) as NsdManager
  private val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
  private var multicastLock: WifiManager.MulticastLock? = null

  private var registrationListener: NsdManager.RegistrationListener? = null
  private var discoveryListener: NsdManager.DiscoveryListener? = null

  // Pre-API 34 NsdManager can resolve only one service at a time.
  private val resolveQueue = ArrayDeque<NsdServiceInfo>()
  private var resolving = false

  // ---- Host ----
  fun register(port: Int, roomId: String, deviceName: String) {
    unregister()
    val info = NsdServiceInfo().apply {
      serviceName = "P2PCall-$roomId"
      serviceType = NSD_SERVICE_TYPE
      setPort(port)
      setAttribute("roomId", roomId)
      setAttribute("name", deviceName.take(48))
    }
    val l = object : NsdManager.RegistrationListener {
      override fun onServiceRegistered(info: NsdServiceInfo) {
        Log.i(TAG, "Registered ${info.serviceName}")
      }
      override fun onRegistrationFailed(info: NsdServiceInfo, code: Int) {
        Log.w(TAG, "Register failed $code")
      }
      override fun onServiceUnregistered(info: NsdServiceInfo) {
        Log.i(TAG, "Unregistered")
      }
      override fun onUnregistrationFailed(info: NsdServiceInfo, code: Int) = Unit
    }
    registrationListener = l
    nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, l)
  }

  fun unregister() {
    registrationListener?.let { runCatching { nsd.unregisterService(it) } }
    registrationListener = null
  }

  // ---- Client ----
  @Synchronized
  fun startDiscovery() {
    if (discoveryListener != null) return
    multicastLock = wifi.createMulticastLock("p2pcall-nsd").apply {
      setReferenceCounted(false)
      acquire()
    }
    val l = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(type: String) = listener.onDiscoveryStateChanged(true, null)
      override fun onDiscoveryStopped(type: String) = listener.onDiscoveryStateChanged(false, null)
      override fun onStartDiscoveryFailed(type: String, code: Int) {
        listener.onDiscoveryStateChanged(false, "start_failed_$code")
        synchronized(this@NsdHelper) { discoveryListener = null }
      }
      override fun onStopDiscoveryFailed(type: String, code: Int) = Unit
      override fun onServiceFound(info: NsdServiceInfo) {
        if (info.serviceType.contains("_p2pcall")) enqueueResolve(info)
      }
      override fun onServiceLost(info: NsdServiceInfo) = listener.onHostLost(info.serviceName)
    }
    discoveryListener = l
    nsd.discoverServices(NSD_SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, l)
  }

  @Synchronized
  fun stopDiscovery() {
    discoveryListener?.let { runCatching { nsd.stopServiceDiscovery(it) } }
    discoveryListener = null
    resolveQueue.clear()
    resolving = false
    multicastLock?.let { if (it.isHeld) it.release() }
    multicastLock = null
  }

  @Synchronized
  private fun enqueueResolve(info: NsdServiceInfo) {
    resolveQueue.add(info)
    if (!resolving) resolveNext()
  }

  @Synchronized
  private fun resolveNext() {
    val next = resolveQueue.poll()
    if (next == null || discoveryListener == null) {
      resolving = false
      return
    }
    resolving = true
    @Suppress("DEPRECATION")
    nsd.resolveService(next, object : NsdManager.ResolveListener {
      override fun onResolveFailed(info: NsdServiceInfo, code: Int) {
        Log.w(TAG, "Resolve failed ${info.serviceName} $code")
        resolveNext()
      }

      override fun onServiceResolved(info: NsdServiceInfo) {
        val ip = hostIpv4(info)
        val roomId = info.attributes["roomId"]?.toString(Charsets.UTF_8)
          ?: info.serviceName.removePrefix("P2PCall-")
        val name = info.attributes["name"]?.toString(Charsets.UTF_8) ?: "Host $roomId"
        if (ip != null) listener.onHostFound(DiscoveredHost(info.serviceName, ip, info.port, roomId, name))
        resolveNext()
      }
    })
  }

  private fun hostIpv4(info: NsdServiceInfo): String? {
    return if (Build.VERSION.SDK_INT >= 34) {
      info.hostAddresses.firstOrNull { it is Inet4Address }?.hostAddress
        ?: info.hostAddresses.firstOrNull()?.hostAddress
    } else {
      @Suppress("DEPRECATION")
      info.host?.hostAddress
    }
  }

  fun shutdown() {
    stopDiscovery()
    unregister()
  }

  companion object {
    private const val TAG = "P2P/Nsd"
  }
}
