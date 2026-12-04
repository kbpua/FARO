import React, { useEffect, useRef, useCallback, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap, ZoomControl } from 'react-leaflet';
import L from 'leaflet';
import { Place } from '../../types/place';
import { useDateStore } from '../../store/useDateStore';
import { ClusteredMarkers } from './ClusteredMarkers';
import { MapCluster } from '../../services/api';
const Viewport:React.FC<{onChange:(viewport:{bounds:string;zoom:number})=>void}> = ({onChange})=>{
  const map=useMap();
  useEffect(()=>{
    const update=()=>{const b=map.getBounds(),wrap=(n:number)=>((n+180)%360+360)%360-180;const world=b.getEast()-b.getWest()>=360;onChange({bounds:[world?-180:wrap(b.getWest()),Math.max(-85.051128,b.getSouth()),world?180:wrap(b.getEast()),Math.min(85.051128,b.getNorth())].join(','),zoom:map.getZoom()});};
    map.on('moveend zoomend resize',update);update();return ()=>{map.off('moveend zoomend resize',update);};
  },[map,onChange]);return null;
};
const AggregateMarkers:React.FC<{clusters:MapCluster[]}> = ({clusters})=>{
  const map=useMap();
  return <>{clusters.map(c=><Marker key={`${c.id}:${c.count}`} position={[c.lat,c.lng]} title={`${c.count} places. Zoom in`} icon={L.divIcon({className:'faro-aggregate',html:`<span>${c.count}</span>`,iconSize:[42,42],iconAnchor:[21,21]})} eventHandlers={{click:()=>map.fitBounds([[c.bounds[1],c.bounds[0]],[c.bounds[3],c.bounds[2]]],{padding:[30,30],maxZoom:22})}} />)}</>;
};

const MapCenterUpdater: React.FC<{ lat: number; lng: number; radiusKm: number }> = ({ lat, lng, radiusKm }) => {
  const map = useMap();
  const prevCoords = useRef<{ lat: number; lng: number; radius: number } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, [map]);

  useEffect(() => {
    const isFirstRun = prevCoords.current === null;
    const hasLocationChanged =
      !prevCoords.current ||
      Math.abs(prevCoords.current.lat - lat) > 0.0001 ||
      Math.abs(prevCoords.current.lng - lng) > 0.0001 ||
      prevCoords.current.radius !== radiusKm;

    if (hasLocationChanged) {
      prevCoords.current = { lat, lng, radius: radiusKm };
      const targetZoom = radiusKm <= 2 ? 16 : radiusKm <= 5 ? 15 : 13;

      if (isFirstRun) {
        map.setView([lat, lng], targetZoom, { animate: false });
      } else {
        map.flyTo([lat, lng], targetZoom, {
          duration: 0.8,
          easeLinearity: 0.25,
        });
      }
    }
  }, [lat, lng, radiusKm, map]);

  return null;
};

const userLocationIcon = L.divIcon({
  className: 'custom-user-icon',
  html: `
    <div class="relative flex items-center justify-center">
      <div class="absolute w-6 h-6 bg-[#753424]/25 rounded-full animate-ping"></div>
      <div class="w-4 h-4 bg-[#753424] border-2 border-white rounded-full shadow-ambient flex items-center justify-center">
        <div class="w-1.5 h-1.5 bg-white rounded-full"></div>
      </div>
    </div>
  `,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

export const DateMap: React.FC<{
  places: Place[];
  clusters?: MapCluster[];
  onViewport?: (viewport:{bounds:string;zoom:number}) => void;
  selectedPlace?: Place|null;
  onSelectPlace: (place: Place) => void;
  onMapReady?: () => void;
}> = ({ places, clusters=[], onViewport, selectedPlace, onSelectPlace, onMapReady }) => {
  const {
    selectedLocation,
    selectedPlaceId,
    searchRadiusKm,
  } = useDateStore();

  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);

  const center: [number, number] = [selectedLocation.lat, selectedLocation.lng];

  const handleHoverPlace = useCallback(
    (id: string | null) => setHoveredPlaceId(id),
    [setHoveredPlaceId]
  );

  return (
    <div className="w-full h-full relative overflow-hidden bg-white">
      <MapContainer
        center={center}
        zoom={searchRadiusKm <= 2 ? 16 : 14}
        maxZoom={22}
        scrollWheelZoom={false}
        zoomControl={false}
        doubleClickZoom={true}
        className="w-full h-full z-10"
        whenReady={onMapReady}
      >
        <TileLayer
          maxNativeZoom={19}
          maxZoom={22}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {onViewport && <Viewport onChange={onViewport} />}
        <AggregateMarkers clusters={clusters} />

        <MapCenterUpdater
          lat={selectedLocation.lat}
          lng={selectedLocation.lng}
          radiusKm={searchRadiusKm}
        />

        <ZoomControl position="topright" />

        <Circle
          center={center}
          radius={searchRadiusKm * 1000}
          pathOptions={{
            color: '#753424',
            fillColor: '#753424',
            fillOpacity: 0.05,
            weight: 1.5,
            dashArray: '4, 8',
          }}
        />

        <Marker position={center} icon={userLocationIcon}>
          <Popup>
            <div className="p-2.5 text-center text-xs font-semibold text-[#181614]">
              <span className="text-[#753424] font-bold block mb-0.5 tracking-editorial">Search Origin</span>
              {selectedLocation.name}
            </div>
          </Popup>
        </Marker>

        <ClusteredMarkers
          places={selectedPlace && selectedPlace.lat!=null && selectedPlace.lng!=null && !places.some(p=>p.id===selectedPlace.id) ? [...places,selectedPlace] : places}
          selectedPlaceId={selectedPlaceId}
          hoveredPlaceId={hoveredPlaceId}
          onSelectPlace={onSelectPlace}
          onHoverPlace={handleHoverPlace}
        />
      </MapContainer>
    </div>
  );
};
