import { createContext, useContext } from 'react';

export interface ParallaxLayerConfig {
  id: string;
  depth: number;
  maxMove?: number;
  maxRotate?: number;
  invert?: boolean;
}

export interface ParallaxVector {
  x: number;
  y: number;
}

export interface ParallaxContextValue {
  registerLayer: (config: ParallaxLayerConfig, element: HTMLElement) => void;
  unregisterLayer: (id: string) => void;
  active: boolean;
}

export const ParallaxContext = createContext<ParallaxContextValue | null>(null);

export function useParallaxContext(): ParallaxContextValue | null {
  return useContext(ParallaxContext);
}
