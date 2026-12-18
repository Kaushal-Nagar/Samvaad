import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import NativeP2PVideoView from '../specs/P2PVideoViewNativeComponent';

interface Props {
  stream: 'local' | 'remote';
  mirror?: boolean;
  scaleMode?: 'cover' | 'contain';
  style?: StyleProp<ViewStyle>;
}

/** Native WebRTC TextureView bound to the local or remote track. */
export function P2PVideoView({stream, mirror = false, scaleMode = 'cover', style}: Props) {
  return <NativeP2PVideoView streamKind={stream} mirror={mirror} scaleMode={scaleMode} style={style} />;
}
