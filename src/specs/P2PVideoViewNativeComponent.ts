import type {HostComponent, ViewProps} from 'react-native';
import {codegenNativeComponent} from 'react-native';

export interface NativeProps extends ViewProps {
  /** 'local' renders the camera preview, 'remote' the peer's stream. */
  streamKind: string;
  mirror?: boolean;
  /** 'cover' (default) or 'contain'. */
  scaleMode?: string;
}

export default codegenNativeComponent<NativeProps>(
  'P2PVideoView',
) as HostComponent<NativeProps>;
