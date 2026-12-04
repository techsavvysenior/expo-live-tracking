import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { interpolate, type LatLng } from '@/lib/geo/geo';

/**
 * Glides a marker from its current position to `target` instead of jumping.
 * Live updates arrive every few seconds; without this the courier hops
 * across the map. Jumps longer than `maxGlideMeters` (after a signal gap)
 * snap immediately so the marker never drives through buildings.
 */
export function useAnimatedLatLng(target: LatLng | null, durationMs = 900): LatLng | null {
  const [shown, setShown] = useState<LatLng | null>(target);
  const from = useRef<LatLng | null>(target);
  const frame = useRef<number | null>(null);
  const reduceMotion = useRef(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
  }, []);

  useEffect(() => {
    if (!target) return;
    const start = from.current ?? target;
    if (frame.current !== null) cancelAnimationFrame(frame.current);

    const tooFar = Math.abs(start.latitude - target.latitude) + Math.abs(start.longitude - target.longitude) > 0.004;
    if (reduceMotion.current || tooFar) {
      from.current = target;
      setShown(target);
      return;
    }

    const began = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - began) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      const p = interpolate(start, target, eased);
      from.current = p;
      setShown(p);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [target, durationMs]);

  return shown;
}
