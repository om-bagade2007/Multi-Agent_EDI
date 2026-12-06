import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { PMC_PCMC_BOUNDARY_POLYGON } from '@emergency/shared';
import {
  buildApiUrl,
  DEFAULT_TILE_ATTRIBUTION,
  DEFAULT_TILE_LAYER_URL,
} from '../config.js';

interface LeafletMapPickerProps {
  latitude: number;
  longitude: number;
  onLocationChange: (lat: number, lng: number) => void;
}

export const LeafletMapPicker: React.FC<LeafletMapPickerProps> = ({
  latitude,
  longitude,
  onLocationChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapRef.current) {
      // Create Leaflet custom icon
      const emergencyIcon = L.divIcon({
        className: 'custom-emergency-pin',
        html: `
          <div style="
            background: #DC2626;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            border: 3px solid #ffffff;
            box-shadow: 0 0 10px rgba(220, 38, 38, 0.8);
            display: flex;
            align-items: center;
            justify-content: center;
          ">
            <div style="background: white; width: 6px; height: 6px; border-radius: 50%;"></div>
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      // Initialize Leaflet map
      const map = L.map(mapContainerRef.current, {
        center: [latitude, longitude],
        zoom: 14,
        zoomControl: true,
      });

      // OpenStreetMap tiles (no API key required; overridden by /api/proxy/maps-config if configured)
      const tileLayer = L.tileLayer(DEFAULT_TILE_LAYER_URL, {
        attribution: DEFAULT_TILE_ATTRIBUTION,
        maxZoom: 19,
      }).addTo(map);

      // Show active Pune (PMC + PCMC) service boundary directly on picker map
      L.polygon(
        PMC_PCMC_BOUNDARY_POLYGON.map((pt) => [pt.latitude, pt.longitude] as [number, number]),
        {
          color: '#06B6D4',
          weight: 2,
          dashArray: '6, 5',
          fillColor: '#06B6D4',
          fillOpacity: 0.05,
          interactive: false,
        }
      ).addTo(map);

      fetch(buildApiUrl('/api/proxy/maps-config'))
        .then((res) => (res.ok ? res.json() : null))
        .then((cfg) => {
          if (cfg?.tileLayerUrl && cfg.tileLayerUrl !== DEFAULT_TILE_LAYER_URL) {
            tileLayer.setUrl(cfg.tileLayerUrl);
          }
        })
        .catch(() => undefined);

      const marker = L.marker([latitude, longitude], {
        icon: emergencyIcon,
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onLocationChange(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
      });

      map.on('click', (e: L.LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;
        marker.setLatLng([lat, lng]);
        onLocationChange(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
      });

      mapRef.current = map;
      markerRef.current = marker;

      // Invalidate size to ensure full rendering
      setTimeout(() => {
        map.invalidateSize();
      }, 250);
    } else {
      // Update marker and pan map when coordinates change externally
      const currentPos = markerRef.current?.getLatLng();
      if (currentPos && (currentPos.lat !== latitude || currentPos.lng !== longitude)) {
        markerRef.current?.setLatLng([latitude, longitude]);
        mapRef.current?.panTo([latitude, longitude]);
      }
    }

    return () => {
      // Cleanup on unmount
    };
  }, [latitude, longitude, onLocationChange]);

  return (
    <div className="relative w-full h-64 rounded-xl overflow-hidden border border-slate-700 shadow-inner">
      <div ref={mapContainerRef} className="w-full h-full z-0" />
      <div className="absolute bottom-2 left-2 z-10 bg-slate-900/90 backdrop-blur px-3 py-1.5 rounded-lg border border-slate-700 text-[11px] text-slate-300 pointer-events-none shadow">
        Click or drag pin to pinpoint exact emergency scene
      </div>
    </div>
  );
};
