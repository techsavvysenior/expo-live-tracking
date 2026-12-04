import { distanceMeters, type LatLng } from '../geo/geo';

export type GeofenceEvent = 'enter' | 'exit' | null;

/**
 * Circular geofence with hysteresis: enter at `radius`, exit only beyond
 * `radius * exitFactor`. Without the gap, GPS noise at the edge produces a
 * storm of enter/exit events (and duplicate "driver arrived" notifications).
 */
export class Geofence {
  private inside = false;

  constructor(
    readonly center: LatLng,
    readonly radius: number,
    private readonly exitFactor = 1.3,
  ) {}

  update(p: LatLng, accuracy = 0): GeofenceEvent {
    const d = distanceMeters(this.center, p);
    if (!this.inside && d + Math.min(accuracy, this.radius) * 0.5 <= this.radius) {
      this.inside = true;
      return 'enter';
    }
    if (this.inside && d > this.radius * this.exitFactor) {
      this.inside = false;
      return 'exit';
    }
    return null;
  }

  get isInside() {
    return this.inside;
  }
}
