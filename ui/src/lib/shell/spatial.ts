/**
 * Zero-allocation bridge letting WorldScene.svelte project ALL 5 world-space 3D
 * menus directly onto their permanent DOM nodes each rAF tick
 * (zero Svelte state churn, zero backdrop-filter lag).
 */
export interface SpatialSink {
  (transformCss: string, opacity: number, zIndex: number, visible: boolean, interactive: boolean): void;
}

const sinks = new Map<string, SpatialSink>();

export function registerSpatialPanel(key: string, sink: SpatialSink): () => void {
  sinks.set(key, sink);
  return () => {
    if (sinks.get(key) === sink) sinks.delete(key);
  };
}

export function getSpatialSink(key: string): SpatialSink | undefined {
  return sinks.get(key);
}
