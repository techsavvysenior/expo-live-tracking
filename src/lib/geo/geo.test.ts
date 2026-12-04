import { bearingDegrees, destination, distanceMeters, headingDelta, isValidCoordinate, regionFor } from './geo';
import { decodePolyline, encodePolyline } from './polyline';
import { buildRoute, pointAlong, projectOntoRoute, remainingPath } from './route';

// Times Square and the Empire State Building, a well-known ~1.1 km pair.
const TIMES_SQ = { latitude: 40.758, longitude: -73.9855 };
const ESB = { latitude: 40.7484, longitude: -73.9857 };

describe('geo', () => {
  it('measures great-circle distance', () => {
    expect(distanceMeters(TIMES_SQ, ESB)).toBeCloseTo(1067, -1);
    expect(distanceMeters(TIMES_SQ, TIMES_SQ)).toBe(0);
  });

  it('computes compass bearings', () => {
    expect(bearingDegrees({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })).toBeCloseTo(0);
    expect(bearingDegrees({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(90);
    expect(bearingDegrees(TIMES_SQ, ESB)).toBeGreaterThan(179);
  });

  it('destination is the inverse of distance and bearing', () => {
    const p = destination(TIMES_SQ, 45, 500);
    expect(distanceMeters(TIMES_SQ, p)).toBeCloseTo(500, 3);
    expect(bearingDegrees(TIMES_SQ, p)).toBeCloseTo(45, 1);
  });

  it('wraps heading differences the short way round', () => {
    expect(headingDelta(350, 10)).toBe(20);
    expect(headingDelta(10, 350)).toBe(-20);
  });

  it('rejects null island and out-of-range coordinates', () => {
    expect(isValidCoordinate({ latitude: 0, longitude: 0 })).toBe(false);
    expect(isValidCoordinate({ latitude: 91, longitude: 0 })).toBe(false);
    expect(isValidCoordinate({ latitude: NaN, longitude: 1 })).toBe(false);
    expect(isValidCoordinate(TIMES_SQ)).toBe(true);
  });

  it('builds a padded camera region', () => {
    const r = regionFor([TIMES_SQ, ESB]);
    expect(r.latitudeDelta).toBeGreaterThan(Math.abs(TIMES_SQ.latitude - ESB.latitude));
  });
});

describe('polyline', () => {
  it('decodes the reference example from the format spec', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      { latitude: 38.5, longitude: -120.2 },
      { latitude: 40.7, longitude: -120.95 },
      { latitude: 43.252, longitude: -126.453 },
    ]);
  });

  it('round-trips at precision 5 and 6', () => {
    const pts = [TIMES_SQ, ESB, { latitude: -33.8688, longitude: 151.2093 }];
    expect(decodePolyline(encodePolyline(pts))).toEqual(pts);
    expect(decodePolyline(encodePolyline(pts, 6), 6)).toEqual(pts);
  });

  it('throws on a truncated string', () => {
    expect(() => decodePolyline('_p~iF~ps|U_')).toThrow('Malformed polyline');
  });
});

describe('route', () => {
  // An L-shaped route: 1 km north, then 1 km east.
  const a = { latitude: 40.7, longitude: -74 };
  const b = destination(a, 0, 1000);
  const c = destination(b, 90, 1000);
  const route = buildRoute([a, b, c]);

  it('knows its length', () => {
    expect(route.length).toBeCloseTo(2000, 0);
  });

  it('snaps a noisy position onto the closest segment', () => {
    const noisy = destination(destination(a, 0, 400), 90, 15);
    const p = projectOntoRoute(route, noisy);
    expect(p.segment).toBe(0);
    expect(p.along).toBeCloseTo(400, 0);
    expect(p.offset).toBeCloseTo(15, 0);
  });

  it('finds the point at a distance along the route', () => {
    const { point, segment } = pointAlong(route, 1500);
    expect(segment).toBe(1);
    expect(distanceMeters(point, destination(b, 90, 500))).toBeLessThan(1);
  });

  it('clamps distances outside the route', () => {
    expect(pointAlong(route, -50).point).toEqual(a);
    expect(distanceMeters(pointAlong(route, 99_999).point, c)).toBeLessThan(0.01);
  });

  it('returns the path still ahead', () => {
    const ahead = remainingPath(route, 1500);
    expect(ahead).toHaveLength(2);
    expect(ahead[1]).toEqual(c);
  });

  it('uses the segment hint to avoid jumping ahead on looping routes', () => {
    const loop = buildRoute([a, b, destination(a, 90, 10)]);
    const nearStart = destination(a, 0, 5);
    expect(projectOntoRoute(loop, nearStart, 0).segment).toBe(0);
  });
});
