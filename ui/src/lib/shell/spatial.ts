/**
 * Tiny zero-allocation bridge letting WorldScene.svelte project the active tab's
 * 3D world-space panel anchor directly onto the mounted DOM element each rAF tick
 * (no Svelte state churn, zero backdrop-filter lag).
 */
export interface SpatialSink {
  (transformCss: string, opacity: number, interactive: boolean): void;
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
