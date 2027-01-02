import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApi } from './api.ts';
import { EDGE } from './look.ts';

const BASES = {
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attribution: 'Tiles © Esri' },
  street: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap contributors' },
};
/** The station on a map, with the boundary of the protected area. With onMove, the station can be placed by clicking or dragging. */
export default function StationMap({ lat, lon, base, boundary, color, onMove }: { lat?: number | null; lon?: number | null; base?: string; boundary?: string; color?: string; onMove?: (lat: number, lon: number) => void }) {
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map>(null), pin = useRef<L.Marker>(null), shape = useRef<L.GeoJSON>(null), move = useRef(onMove);
  move.current = onMove;
  const saved = useApi<{ base?: string; boundary?: string; line?: string }>('area').data, b = (base ?? saved?.base ?? 'satellite') as keyof typeof BASES, edge = boundary ?? saved?.boundary ?? '', ink = color ?? saved?.line ?? EDGE;
  useEffect(() => {
    const m = (map.current = L.map(el.current!, { scrollWheelZoom: !!onMove, zoomAnimation: false }).setView([lat ?? 17.2, lon ?? 120.55], lat != null ? 14 : 9));
    m.on('click', (e) => move.current?.(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)));
    const seen = new ResizeObserver(() => m.invalidateSize()); seen.observe(el.current!);
    return () => { seen.disconnect(); m.remove(); pin.current = null; };
  }, []);
  useEffect(() => { const x = L.tileLayer(BASES[b].url, { maxZoom: 19, attribution: BASES[b].attribution }).addTo(map.current!); return () => { x.remove(); }; }, [b]);
  useEffect(() => {
    if (!edge) return;
    const x = L.geoJSON(JSON.parse(edge), { interactive: false, style: { color: ink, weight: 2.5, fillOpacity: 0.1 }, pointToLayer: (_f, p) => L.circleMarker(p, { radius: 3 }) }).addTo(map.current!), box = x.getBounds();
    shape.current = x; if (box.isValid()) map.current!.fitBounds(box, { padding: [20, 20] });
    return () => { x.remove(); shape.current = null; };
  }, [edge]);
  // A new color does not move the map.
  useEffect(() => { shape.current?.setStyle({ color: ink }); }, [ink]);
  useEffect(() => {
    if (lat == null || lon == null) { pin.current?.remove(); pin.current = null; return; }
    if (!pin.current) {
      pin.current = L.marker([lat, lon], { draggable: !!onMove, alt: 'Station', icon: L.divIcon({ className: 'mpin', iconSize: [22, 22] }) }).addTo(map.current!);
      pin.current.on('dragend', () => { const p = pin.current!.getLatLng(); move.current?.(+p.lat.toFixed(6), +p.lng.toFixed(6)); });
    } else pin.current.setLatLng([lat, lon]);
    if (!map.current!.getBounds().contains([lat, lon])) map.current!.setView([lat, lon], 14);
  }, [lat, lon]);
  return <div className="map" ref={el} role="group" aria-label="Map of the station" />;
}

const round = (c: any): any => (Array.isArray(c) ? (typeof c[0] === 'number' ? [+c[0].toFixed(6), +c[1].toFixed(6)] : c.map(round)) : c);
/** Reads a GeoJSON or KML boundary. Only the shapes are kept, not the names or notes in the file. */
export function readBoundary(name: string, text: string): string {
  let shapes: any[] = [];
  if (/\.kml$/i.test(name)) {
    const doc = new DOMParser().parseFromString(text, 'text/xml'), ring = (e: Element) => (e.textContent ?? '').trim().split(/\s+/).map((p) => p.split(',').slice(0, 2).map(Number));
    shapes = [...doc.getElementsByTagName('Polygon')].map((p) => ({ type: 'Polygon', coordinates: [...p.getElementsByTagName('coordinates')].map(ring) }));
  } else {
    const walk = (o: any): any[] => (!o ? [] : o.type === 'FeatureCollection' ? (o.features ?? []).flatMap(walk) : o.type === 'Feature' ? walk(o.geometry) : o.type === 'GeometryCollection' ? (o.geometries ?? []).flatMap(walk) : /^(Multi)?Polygon$/.test(o.type) ? [{ type: o.type, coordinates: o.coordinates }] : []);
    try { shapes = walk(JSON.parse(text)); } catch { throw new Error('This is not a GeoJSON file.'); }
  }
  if (!shapes.length) throw new Error('No boundary (polygon) was found in this file.');
  const flat = shapes.flatMap((s) => s.coordinates.flat(Infinity)) as number[];
  if (!flat.every(Number.isFinite) || flat.some((v) => Math.abs(v) > 180)) throw new Error('The coordinates are not latitude and longitude. Export the file as WGS 84.');
  return JSON.stringify({ type: 'FeatureCollection', features: shapes.map((s) => ({ type: 'Feature', properties: {}, geometry: { type: s.type, coordinates: round(s.coordinates) } })) });
}
