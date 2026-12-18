package com.localvideocall.p2p

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.viewmanagers.P2PVideoViewManagerDelegate
import com.facebook.react.viewmanagers.P2PVideoViewManagerInterface

@ReactModule(name = P2PVideoViewManager.NAME)
class P2PVideoViewManager :
  SimpleViewManager<P2PVideoView>(),
  P2PVideoViewManagerInterface<P2PVideoView> {

  private val delegate = P2PVideoViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<P2PVideoView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): P2PVideoView = P2PVideoView(context)

  @ReactProp(name = "streamKind")
  override fun setStreamKind(view: P2PVideoView, value: String?) = view.setStreamKind(value ?: "remote")

  @ReactProp(name = "mirror")
  override fun setMirror(view: P2PVideoView, value: Boolean) = view.setMirror(value)

  @ReactProp(name = "scaleMode")
  override fun setScaleMode(view: P2PVideoView, value: String?) = view.setScaleMode(value ?: "cover")

  override fun onDropViewInstance(view: P2PVideoView) {
    view.dispose()
    super.onDropViewInstance(view)
  }

  companion object {
    const val NAME = "P2PVideoView"
  }
}
