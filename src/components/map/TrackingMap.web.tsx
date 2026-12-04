import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, Pattern, Polyline, Rect } from 'react-native-svg';

import { useAnimatedLatLng } from '@/hooks/useAnimatedLatLng';
import type { LatLng } from '@/lib/geo/geo';
import { useTheme } from '@/theme';
import { CourierPin, PlacePin } from './Pins';
import type { TrackingMapProps } from './types';

/**
 * Web fallback. react-native-maps has no web renderer, so the browser build
 * draws the route on a schematic street grid with SVG. Same props, same
 * markers, same animation, so the web demo and screenshots match the app.
 */
export function TrackingMap({ route, ahead, pickup, dropoff, courier, heading, accuracy, offRoute, signal, bottomInset }: TrackingMapProps) {
  const theme = useTheme();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const animated = useAnimatedLatLng(courier);
  // The hook keeps its last value; hide the marker as soon as there is no courier to show.
  const shown = courier ? animated : null;

  const project = useMemo(() => {
    const pts = route.length ? route : [pickup, dropoff];
    const lats = pts.map((p) => p.latitude);
    const lngs = pts.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const midLat = (minLat + maxLat) / 2;
    const kx = Math.cos((midLat * Math.PI) / 180);
    const w = (maxLng - minLng) * kx || 1e-6;
    const h = maxLat - minLat || 1e-6;
    const pad = 56;
    const top = 110;
    const availW = Math.max(1, size.width - pad * 2);
    const availH = Math.max(1, size.height - top - bottomInset - pad);
    const scale = Math.min(availW / w, availH / h);
    const offX = pad + (availW - w * scale) / 2;
    const offY = top + (availH - h * scale) / 2;
    return (p: LatLng) => ({ x: offX + (p.longitude - minLng) * kx * scale, y: offY + (maxLat - p.latitude) * scale, scale });
  }, [route, pickup, dropoff, size, bottomInset]);

  const toPoints = (pts: LatLng[]) => pts.map((p) => `${project(p).x},${project(p).y}`).join(' ');
  const pin = (p: LatLng, w: number, h: number, anchorY: number) => ({ left: project(p).x - w / 2, top: project(p).y - h * anchorY });
  const metersPerDegree = 111_320;

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.dark ? '#141A2A' : '#EEF1F5' }]} onLayout={(e) => setSize(e.nativeEvent.layout)}>
      {size.width > 0 ? (
        <>
          <Svg width={size.width} height={size.height}>
            <Defs>
              <Pattern id="blocks" width="46" height="30" patternUnits="userSpaceOnUse" patternTransform="rotate(-29)">
                <Rect width="46" height="30" fill={theme.dark ? '#141A2A' : '#EEF1F5'} />
                <Rect x="3" y="3" width="40" height="24" rx="3" fill={theme.dark ? '#1B2236' : '#E3E7EE'} />
              </Pattern>
            </Defs>
            <Rect width={size.width} height={size.height} fill="url(#blocks)" />
            <Polyline points={toPoints(route)} fill="none" stroke={theme.color.routeDone} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
            {ahead && ahead.length > 1 ? (
              <Polyline points={toPoints(ahead)} fill="none" stroke={theme.color.route} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
            ) : null}
            {offRoute && shown ? (
              <Line x1={project(shown).x} y1={project(shown).y} x2={project(dropoff).x} y2={project(dropoff).y} stroke={theme.color.route} strokeWidth={3} strokeDasharray="6 8" />
            ) : null}
            {shown && accuracy && accuracy > 15 ? (
              <Circle cx={project(shown).x} cy={project(shown).y} r={(accuracy / metersPerDegree) * project(shown).scale} fill={theme.color.accent} fillOpacity={0.13} />
            ) : null}
          </Svg>
          <View style={[styles.marker, pin(pickup, 30, 38, 1)]}>
            <PlacePin kind="pickup" />
          </View>
          <View style={[styles.marker, pin(dropoff, 30, 38, 1)]}>
            <PlacePin kind="dropoff" />
          </View>
          {shown ? (
            <View style={[styles.marker, pin(shown, 64, 64, 0.5)]}>
              <CourierPin heading={heading} signal={signal} />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { position: 'absolute' },
});
