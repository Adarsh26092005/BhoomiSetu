import { BadRequestException } from '@nestjs/common';

/** Generous bounding box of India (incl. islands), WGS84. */
const INDIA_BBOX = { minLng: 68, maxLng: 98, minLat: 6, maxLat: 38 };

type Ring = number[][];

/**
 * Validates a surveyed parcel boundary supplied by an officer: a GeoJSON Polygon or MultiPolygon in
 * WGS84 inside India, with closed rings of at least 4 positions. Nothing is generated or adjusted —
 * a boundary is stored exactly as surveyed, or not at all.
 */
export function validateParcelGeometry(geometry: unknown): {
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
  centroid: { lat: number; lng: number };
} {
  const g = geometry as { type?: unknown; coordinates?: unknown };
  if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon') || !Array.isArray(g.coordinates)) {
    throw new BadRequestException('The boundary must be a GeoJSON Polygon or MultiPolygon');
  }
  const polygons = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as unknown[];
  if (polygons.length === 0 || polygons.length > 50) throw new BadRequestException('The boundary has no polygons');

  let sumLng = 0;
  let sumLat = 0;
  let n = 0;
  let total = 0;
  for (const poly of polygons) {
    if (!Array.isArray(poly) || poly.length === 0) throw new BadRequestException('Each polygon needs an outer ring');
    for (const ring of poly as Ring[]) {
      if (!Array.isArray(ring) || ring.length < 4) throw new BadRequestException('Each ring needs at least 4 positions');
      total += ring.length;
      if (total > 20000) throw new BadRequestException('The boundary has too many positions');
      for (const pos of ring) {
        if (!Array.isArray(pos) || pos.length < 2 || !pos.every((v) => typeof v === 'number' && Number.isFinite(v))) {
          throw new BadRequestException('Positions must be [longitude, latitude] numbers');
        }
        const [lng, lat] = pos;
        if (lng < INDIA_BBOX.minLng || lng > INDIA_BBOX.maxLng || lat < INDIA_BBOX.minLat || lat > INDIA_BBOX.maxLat) {
          throw new BadRequestException('The boundary lies outside India (positions are [longitude, latitude])');
        }
      }
      const [f, l] = [ring[0], ring[ring.length - 1]];
      if (f[0] !== l[0] || f[1] !== l[1]) throw new BadRequestException('Each ring must be closed (first = last position)');
      // Centroid approximation from the outer ring vertices (excluding the closing duplicate).
      if (ring === (poly as Ring[])[0]) {
        for (const [lng, lat] of ring.slice(0, -1)) {
          sumLng += lng;
          sumLat += lat;
          n++;
        }
      }
    }
  }
  return {
    geometry: { type: g.type, coordinates: g.coordinates },
    centroid: { lat: Number((sumLat / n).toFixed(7)), lng: Number((sumLng / n).toFixed(7)) },
  };
}
