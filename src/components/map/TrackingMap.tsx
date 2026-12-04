import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';

import { useAnimatedLatLng } from '@/hooks/useAnimatedLatLng';
import { regionFor } from '@/lib/geo/geo';
import { useTheme } from '@/theme';
import { CourierPin, PlacePin } from './Pins';
import type { TrackingMapProps } from './types';

/**
 * Native map (Apple Maps on iOS, Google Maps on Android) via react-native-maps,
 * which also runs in Expo Go. The web build uses TrackingMap.web.tsx.
 */
export function TrackingMap({ route, ahead, pickup, dropoff, courier, heading, accuracy, offRoute, signal, bottomInset, follow }: TrackingMapProps) {
  const theme = useTheme();
  const map = useRef<MapView>(null);
  const animated = useAnimatedLatLng(courier);
  // The hook keeps its last value; hide the marker as soon as there is no courier to show.
  const shown = courier ? animated : null;
  const initialRegion = useMemo(() => regionFor(route.length ? route : [pickup, dropoff]), [route, pickup, dropoff]);
  const framed = useRef(false);
  const padding = { top: 120, right: 48, bottom: bottomInset + 32, left: 48 };

  // First fix: frame courier and destination together. Afterwards follow gently.
  useEffect(() => {
    if (!courier || !map.current) return;
    if (!framed.current) {
      framed.current = true;
      map.current.fitToCoordinates([courier, dropoff], { edgePadding: padding, animated: true });
    } else if (follow) {
      map.current.animateCamera({ center: courier }, { duration: 800 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courier, follow]);

  return (
    <MapView
      ref={map}
      style={StyleSheet.absoluteFill}
      initialRegion={initialRegion}
      mapPadding={padding}
      userInterfaceStyle={theme.dark ? 'dark' : 'light'}
      showsCompass={false}
      toolbarEnabled={false}
      pitchEnabled={false}
      accessibilityLabel="Map showing the courier, the route and the drop-off"
    >
      <Polyline coordinates={route} strokeColor={theme.color.routeDone} strokeWidth={5} lineCap="round" lineJoin="round" />
      {ahead && ahead.length > 1 ? (
        <Polyline coordinates={ahead} strokeColor={theme.color.route} strokeWidth={6} lineCap="round" lineJoin="round" />
      ) : null}
      {offRoute && courier ? (
        <Polyline coordinates={[courier, dropoff]} strokeColor={theme.color.route} strokeWidth={3} lineDashPattern={[6, 8]} />
      ) : null}

      <Marker coordinate={pickup} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={false} title={pickup.label}>
        <PlacePin kind="pickup" />
      </Marker>
      <Marker coordinate={dropoff} anchor={{ x: 0.5, y: 1 }} tracksViewChanges={false} title={dropoff.label}>
        <PlacePin kind="dropoff" />
      </Marker>

      {shown && accuracy && accuracy > 15 ? (
        <Circle center={shown} radius={accuracy} strokeColor="transparent" fillColor={`${theme.color.accent}22`} />
      ) : null}
      {shown ? (
        <Marker coordinate={shown} anchor={{ x: 0.5, y: 0.5 }} flat tracksViewChanges={signal !== 'live'}>
          <CourierPin heading={heading} signal={signal} />
        </Marker>
      ) : null}
    </MapView>
  );
}
