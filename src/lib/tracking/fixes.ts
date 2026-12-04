import { distanceMeters, isValidCoordinate, type LatLng } from '../geo/geo';

export interface LocationFix extends LatLng {
  /** Horizontal accuracy radius in meters (68% confidence on iOS and Android). */
  accuracy: number;
  /** Device time of the fix, ms since epoch. */
  timestamp: number;
  /** m/s, when the device reports it. */
  speed?: number | null;
  /** Degrees from north, when the device reports it. */
  heading?: number | null;
}

export type FixVerdict = 'ok' | 'invalid' | 'inaccurate' | 'stale' | 'out_of_order' | 'duplicate' | 'jump';

export interface FilterOptions {
  /** Drop fixes less accurate than this, meters. */
  maxAccuracy: number;
  /** Drop fixes older than this when received, ms. Cached fixes are common right after a cold start. */
  maxAgeMs: number;
  /** Drop fixes that imply a faster speed than this, m/s. 60 m/s is about 215 km/h. */
  maxSpeed: number;
}

export const DEFAULT_FILTER: FilterOptions = { maxAccuracy: 65, maxAgeMs: 2 * 60_000, maxSpeed: 60 };

/**
 * Decides whether a raw fix is good enough to show and send.
 * Raw GPS is noisy: cached fixes, Wi-Fi fallbacks with 1 km accuracy and
 * multipath "teleports" near tall buildings all look like real positions.
 */
export function judgeFix(previous: LocationFix | null, next: LocationFix, now: number, opts: FilterOptions = DEFAULT_FILTER): FixVerdict {
  if (!isValidCoordinate(next) || !Number.isFinite(next.accuracy) || next.accuracy < 0) return 'invalid';
  if (next.accuracy > opts.maxAccuracy) return 'inaccurate';
  if (now - next.timestamp > opts.maxAgeMs) return 'stale';
  if (!previous) return 'ok';

  const dt = (next.timestamp - previous.timestamp) / 1000;
  if (dt < 0) return 'out_of_order';
  const moved = distanceMeters(previous, next);
  if (dt === 0) return moved < 1 ? 'duplicate' : 'out_of_order';

  // Allow for both fixes' error margins before calling it a jump.
  const slack = previous.accuracy + next.accuracy;
  if ((moved - slack) / dt > opts.maxSpeed) return 'jump';
  return 'ok';
}

export interface SendPolicy {
  /** Do not send more often than this, ms. */
  minIntervalMs: number;
  /** Send when the device moved at least this far, meters. */
  minDistance: number;
  /** Send a heartbeat at least this often even when stationary, ms. */
  heartbeatMs: number;
}

/** Profiles a driver can choose. Battery saver halves radio use at the cost of a coarser line on the map. */
export const SEND_PROFILES = {
  precise: { minIntervalMs: 2_000, minDistance: 10, heartbeatMs: 20_000 },
  balanced: { minIntervalMs: 5_000, minDistance: 25, heartbeatMs: 30_000 },
  batterySaver: { minIntervalMs: 15_000, minDistance: 75, heartbeatMs: 60_000 },
} satisfies Record<string, SendPolicy>;

export type SendProfile = keyof typeof SEND_PROFILES;

export function shouldSend(lastSent: LocationFix | null, fix: LocationFix, policy: SendPolicy): boolean {
  if (!lastSent) return true;
  const elapsed = fix.timestamp - lastSent.timestamp;
  if (elapsed >= policy.heartbeatMs) return true;
  if (elapsed < policy.minIntervalMs) return false;
  return distanceMeters(lastSent, fix) >= policy.minDistance;
}

export type SignalQuality = 'live' | 'weak' | 'lost';

/** What the customer sees about the driver's connection. */
export function signalQuality(lastFix: LocationFix | null, now: number): SignalQuality {
  if (!lastFix) return 'lost';
  const age = now - lastFix.timestamp;
  if (age > 60_000) return 'lost';
  if (age > 20_000 || lastFix.accuracy > 40) return 'weak';
  return 'live';
}
