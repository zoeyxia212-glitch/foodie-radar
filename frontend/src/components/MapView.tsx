import 'leaflet/dist/leaflet.css';
import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet';
import { api } from '../api';
import type { Filters, LatLon, MapPin } from '../types';
import { fmt } from './ui';

const AUCKLAND: [number, number] = [-36.85, 174.76];

interface Props {
  filters: Filters;
  /** Shown if the full set can't be loaded. */
  fallback: MapPin[];
  here: LatLon | null;
  onOpen: (id: number) => void;
}

/** Colour by authenticity score: green = loved by native reviewers, grey = no reviews yet. */
function colourFor(r: MapPin): string {
  const score = r.nativeRating ?? r.overallRating;
  if (score === null) return '#a39a91';
  if (score >= 4.3) return '#2f7d5b';
  if (score >= 3.5) return '#c98a1b';
  return '#d6452c';
}

export default function MapView({ filters, fallback, here, onOpen }: Props) {
  const [pins, setPins] = useState<MapPin[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true; // ignore answers to an older filter
    api
      .mapPins(filters, here)
      .then((p) => {
        if (!current) return;
        setPins(p);
        setFailed(false);
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [filters, here]);

  const items = failed ? fallback : pins ?? [];
  const located = items.filter((r) => r.latitude !== null && r.longitude !== null);
  const center: [number, number] = here ? [here.lat, here.lon] : AUCKLAND;

  return (
    <div className="map-wrap">
      <MapContainer center={center} zoom={here ? 14 : 11} scrollWheelZoom preferCanvas className="map">
        {/* OSM's public tiles are fine for development; use a tile provider for production traffic. */}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {here && (
          <CircleMarker center={[here.lat, here.lon]} radius={7} pathOptions={{ color: '#4a7bd8', fillOpacity: 0.9 }}>
            <Tooltip>You are here</Tooltip>
          </CircleMarker>
        )}

        {located.map((r) => (
          <CircleMarker
            key={r.id}
            center={[r.latitude!, r.longitude!]}
            radius={r.reviewCount > 0 ? 9 : 5}
            pathOptions={{ color: '#fff', weight: r.reviewCount > 0 ? 2 : 1, fillColor: colourFor(r), fillOpacity: 0.95 }}
          >
            <Popup>
              <div className="map-popup">
                <b>{r.flag} {r.name}</b>
                <div className="muted small">
                  {r.cuisineName} · {r.suburb || r.area}
                  {r.distanceKm !== null && ` · ${r.distanceKm} km`}
                </div>
                <div className="small">
                  Authenticity {fmt(r.nativeRating)} · Overall {fmt(r.overallRating)} · {r.reviewCount} reviews
                </div>
                <button type="button" className="link" onClick={() => onOpen(r.id)}>View details →</button>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      <div className="map-legend">
        <span><i style={{ background: '#2f7d5b' }} />4.3+</span>
        <span><i style={{ background: '#c98a1b' }} />3.5–4.2</span>
        <span><i style={{ background: '#d6452c' }} />&lt;3.5</span>
        <span><i style={{ background: '#a39a91' }} />No reviews yet</span>
        <span className="muted">
          {failed ? 'Showing loaded restaurants only' : pins ? `${located.length} on the map` : 'Loading restaurants…'}
        </span>
      </div>
    </div>
  );
}
