package com.localvideocall.p2p.system

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import org.json.JSONArray
import org.json.JSONObject
import java.net.Inet4Address
import java.net.NetworkInterface

/**
 * Watches Wi-Fi availability (used to trigger immediate reconnects) and lists this device's
 * LAN IPv4 addresses, including hotspot interfaces that are not the "default" network.
 */
class NetworkMonitor(context: Context, private val onWifiChanged: (available: Boolean) -> Unit) {

  private val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
  private var registered = false

  private val callback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) = onWifiChanged(true)
    override fun onLost(network: Network) = onWifiChanged(false)
  }

  fun start() {
    if (registered) return
    val request = android.net.NetworkRequest.Builder()
      .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
      .build()
    cm.registerNetworkCallback(request, callback)
    registered = true
  }

  fun stop() {
    if (!registered) return
    runCatching { cm.unregisterNetworkCallback(callback) }
    registered = false
  }

  companion object {
    /** [{interface, ip}] for every up, non-loopback, site-local IPv4 address. */
    fun localIpv4Addresses(): JSONArray {
      val out = JSONArray()
      runCatching {
        NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
          .filter { it.isUp && !it.isLoopback }
          .forEach { nif ->
            nif.inetAddresses.toList()
              .filter { it is Inet4Address && it.isSiteLocalAddress }
              .forEach { addr ->
                out.put(JSONObject().put("interface", nif.name).put("ip", addr.hostAddress))
              }
          }
      }
      return out
    }
  }
}
