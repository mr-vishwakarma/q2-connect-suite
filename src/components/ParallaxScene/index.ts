export { ParallaxScene } from './ParallaxScene';
export type { ParallaxSceneProps } from './ParallaxScene';

export { ParallaxLayer } from './ParallaxLayer';
export type { ParallaxLayerProps } from './ParallaxLayer';

export { ParallaxContext, useParallaxContext } from './parallaxContext';
export type {
  ParallaxContextValue,
  ParallaxLayerConfig,
  ParallaxVector,
} from './parallaxContext';

export { usePointerParallax } from './usePointerParallax';
export type { UsePointerParallaxOptions } from './usePointerParallax';

export { useDeviceOrientation, MOTION_DENIED_STORAGE_KEY } from './useDeviceOrientation';
export type {
  MotionSensorStatus,
  UseDeviceOrientationOptions,
  UseDeviceOrientationResult,
} from './useDeviceOrientation';
