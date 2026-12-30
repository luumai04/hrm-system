import L from 'leaflet';
import { useEffect } from 'react';
import { Circle, CircleMarker, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';

// Ghim tự vẽ bằng CSS để không phụ thuộc ảnh mặc định của Leaflet khi đóng gói.
const pinIcon = L.divIcon({
  className: '',
  html: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:var(--primary);border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng]);
  }, [map, lat, lng]);
  return null;
}

function ClickToPlace({ onPlace }: { onPlace: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (event) => onPlace(event.latlng.lat, event.latlng.lng) });
  return null;
}

interface MapProps {
  lat: number;
  lng: number;
  radius: number;
  me?: { lat: number; lng: number } | null;
  onPlace?: (lat: number, lng: number) => void;
  className?: string;
}

export function LocationMap({ lat, lng, radius, me, onPlace, className }: MapProps) {
  return (
    <MapContainer center={[lat, lng]} zoom={16} className={className ?? 'h-64 w-full rounded-lg'} scrollWheelZoom={false}>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Recenter lat={lat} lng={lng} />
      <Circle center={[lat, lng]} radius={radius} pathOptions={{ className: 'stroke-primary fill-primary', weight: 1, fillOpacity: 0.12 }} />
      <Marker
        position={[lat, lng]}
        icon={pinIcon}
        draggable={Boolean(onPlace)}
        eventHandlers={{
          dragend: (event) => {
            const point = (event.target as L.Marker).getLatLng();
            onPlace?.(point.lat, point.lng);
          },
        }}
      />
      {onPlace ? <ClickToPlace onPlace={onPlace} /> : null}
      {me ? <CircleMarker center={[me.lat, me.lng]} radius={7} pathOptions={{ className: 'stroke-foreground fill-foreground', fillOpacity: 1 }} /> : null}
    </MapContainer>
  );
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
