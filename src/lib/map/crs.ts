// Game coordinates -> Leaflet. Same math as the tarkov.dev site, so their SVG
// maps, tiles and API positions line up.
// In-game: x/z is the ground plane, y is height. Leaflet: lat = z, lng = x.

import L from 'leaflet';
import type { Pos } from '../api/types';
import type { MapViewConfig } from '../api/tarkovdev';

function rotate(latLng: L.LatLng, rotation: number | undefined): L.LatLng {
  if (!latLng.lng && !latLng.lat) return L.latLng(0, 0);
  if (!rotation) return latLng;
  const a = (rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const { lng: x, lat: y } = latLng;
  return L.latLng(x * sin + y * cos, x * cos - y * sin);
}

export function makeCrs(cfg: MapViewConfig): L.CRS {
  const [scaleX, marginX, scaleYRaw, marginY] = cfg.transform ?? [1, 0, 1, 0];
  const scaleY = scaleYRaw * -1;
  const rotation = cfg.coordinateRotation ?? 0;
  return L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(scaleX, marginX, scaleY, marginY),
    projection: L.extend({}, L.Projection.LonLat, {
      project: (latLng: L.LatLng) => L.Projection.LonLat.project(rotate(latLng, rotation)),
      unproject: (point: L.Point) => rotate(L.Projection.LonLat.unproject(point), -rotation),
    }),
  }) as L.CRS;
}

export const toLatLng = (p: Pos): L.LatLngTuple => [p.z, p.x];

export function configBounds(cfg: MapViewConfig): L.LatLngBounds | undefined {
  if (!cfg.bounds) return undefined;
  const [[x1, z1], [x2, z2]] = cfg.bounds;
  return L.latLngBounds([z1, x1], [z2, x2]);
}

/**
 * Where to stretch the SVG artwork. Reserve's SVG covers a different area
 * than its tiles (svgBounds); using plain bounds shifted the whole drawing
 * ~20-28 m, which put the Sewer Manhole on the wrong side of the road.
 */
export function svgBoundsOf(cfg: MapViewConfig): L.LatLngBounds | undefined {
  if (!cfg.svgBounds) return configBounds(cfg);
  const [[x1, z1], [x2, z2]] = cfg.svgBounds;
  return L.latLngBounds([z1, x1], [z2, x2]);
}
