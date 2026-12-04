import React, { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { Place } from '../../types/place';
import { formatDistance } from '../../utils/distance';

const createDateMarkerIcon = (selected: boolean, hovered: boolean, _price: number | null, _category?: string | null) => L.divIcon({ className: 'custom-marker-icon', html: '<div class="faro-pin ' + (selected || hovered ? 'active' : '') + '"></div>', iconSize: [28, 36], iconAnchor: [14, 34], popupAnchor: [0, -30] });

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const buildPopupHtml = (place: Place): string => {
  const distanceStr = place.distance != null ? formatDistance(place.distance) : '';
  return `
    <div style="min-width:220px;max-width:260px;font-family:Inter,system-ui,sans-serif;background:#FDFAF6;border-radius:12px;overflow:hidden;">

      <div style="padding:12px 14px 13px;">
        <div style="font-size:14px;font-weight:700;color:#181614;margin-bottom:3px;line-height:1.35;">${escapeHtml(place.name)}</div>
        ${place.address ? `<div style="font-size:11px;color:#6E6258;margin-bottom:6px;line-height:1.4;">${escapeHtml(place.address.split(',')[0])}</div>` : ''}
        ${distanceStr ? `<div style="font-size:12px;color:#753424;font-weight:600;">${distanceStr}</div>` : ''}
        ${place.priceLevel == null ? '<div style="font-size:11px;color:#6E6258;">Price unavailable</div>' : ''}
      </div>
    </div>
  `;
};

interface ClusteredMarkersProps {
  places: Place[];
  selectedPlaceId: string | null;
  hoveredPlaceId: string | null;
  onSelectPlace: (place: Place) => void;
  onHoverPlace: (id: string | null) => void;
}

export const ClusteredMarkers: React.FC<ClusteredMarkersProps> = ({
  places,
  selectedPlaceId,
  hoveredPlaceId,
  onSelectPlace,
  onHoverPlace,
}) => {
  const map = useMap();
  const clusterGroupRef = useRef<L.MarkerClusterGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const placesByIdRef = useRef<Map<string, Place>>(new Map());
  const selectedPlaceRef = useRef<string | null>(null);

  useEffect(() => {
    if (!clusterGroupRef.current) {
      clusterGroupRef.current = L.markerClusterGroup({
        showCoverageOnHover: false,
        maxClusterRadius: 50,
        spiderfyOnMaxZoom: true,
        zoomToBoundsOnClick: true,
        disableClusteringAtZoom: 17,
        chunkedLoading: true,
        iconCreateFunction: (cluster) => {
          const count = cluster.getChildCount();
          let bg = '#C47A5A';   // small  (< 10)
          let size = 36;
          if (count >= 50) { bg = '#5C2619'; size = 48; }       // large
          else if (count >= 10) { bg = '#8C3A27'; size = 42; }  // medium
          return L.divIcon({
            html: `<div style="width:${size}px;height:${size}px;background:${bg};color:#FAF7F2;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:${size < 42 ? 12 : 13}px;font-weight:700;font-family:Inter,system-ui,sans-serif;border:2px solid rgba(255,255,255,0.85);box-shadow:0 2px 8px rgba(92,38,25,0.35);">${count}</div>`,
            className: 'faro-cluster-icon',
            iconSize: L.point(size, size),
          });
        },
      });
      map.addLayer(clusterGroupRef.current);
    }

    const clusterGroup = clusterGroupRef.current;
    const nextIds = new Set(places.map((place) => place.id));

    markersRef.current.forEach((marker, id) => {
      if (nextIds.has(id)) return;
      clusterGroup.removeLayer(marker);
      marker.off();
      markersRef.current.delete(id);
      placesByIdRef.current.delete(id);
    });

    places.forEach(place => {
      if (place.lat == null || place.lng == null) return;
      placesByIdRef.current.set(place.id, place);

      const isSelected = selectedPlaceRef.current === place.id;
      const isHovered = hoveredPlaceId === place.id;
      const icon = createDateMarkerIcon(
        isSelected,
        isHovered,
        place.priceLevel,
        place.category || place.types?.[0]
      );

      const existingMarker = markersRef.current.get(place.id);
      if (existingMarker) {
        existingMarker.setLatLng([place.lat, place.lng]);
        existingMarker.setIcon(icon);
        existingMarker.setPopupContent(buildPopupHtml(place));
        return;
      }

      const marker = L.marker([place.lat, place.lng], { icon, title: place.name, alt: place.name });
      marker.bindPopup(buildPopupHtml(place), { maxWidth: 260 });
      marker.on('mouseover', () => onHoverPlace(place.id));
      marker.on('mouseout', () => onHoverPlace(null));
      marker.on('click', () => {
        selectedPlaceRef.current = place.id;
        marker.openPopup();
        onSelectPlace(placesByIdRef.current.get(place.id) || place);
      });

      markersRef.current.set(place.id, marker);
      clusterGroup.addLayer(marker);
    });

    return () => {
      placesByIdRef.current.clear();
    };
  }, [places, map, onSelectPlace, onHoverPlace]);

  useEffect(() => {
    selectedPlaceRef.current = selectedPlaceId;
    markersRef.current.forEach((marker, id) => {
      const place = placesByIdRef.current.get(id);
      if (!place) return;
      const isSelected = selectedPlaceId === id;
      const isHovered = hoveredPlaceId === id;
      marker.setIcon(
        createDateMarkerIcon(
          isSelected,
          isHovered,
          place.priceLevel,
          place.category || place.types?.[0]
        )
      );

      if (selectedPlaceId === id && !marker.isPopupOpen()) {
        clusterGroupRef.current?.zoomToShowLayer(marker,()=>marker.openPopup());
      }
    });
  }, [selectedPlaceId, hoveredPlaceId, places]);

  useEffect(() => {
    return () => {
      if (clusterGroupRef.current) {
        map.removeLayer(clusterGroupRef.current);
        clusterGroupRef.current = null;
      }
    };
  }, [map]);

  return null;
};
