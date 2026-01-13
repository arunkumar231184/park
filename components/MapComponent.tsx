
import React, { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { LocationSpot, SpotType } from '../types';

interface MapComponentProps {
  center: [number, number];
  spots: LocationSpot[];
  tripSpots: LocationSpot[];
  onSpotSelect: (spot: LocationSpot) => void;
  selectedSpotId?: string;
}

// Custom markers
const createIcon = (type: SpotType, isSelected: boolean, tripIdx?: number) => {
  const color = isSelected 
    ? '#4f46e5' // Indigo
    : tripIdx !== undefined 
      ? '#10b981' // Emerald
      : type === SpotType.EV_CHARGER ? '#059669' : type === SpotType.PARKING ? '#2563eb' : '#7c3aed';
      
  const size = isSelected ? 'w-10 h-10' : 'w-8 h-8';
  
  return L.divIcon({
    className: 'custom-div-icon',
    html: `
      <div class="flex items-center justify-center ${size} rounded-full bg-white shadow-xl border-2 transition-all duration-300" style="border-color: ${color}">
        <div class="w-full h-full rounded-full flex items-center justify-center text-white text-[10px] font-black" style="background-color: ${color}">
          ${tripIdx !== undefined ? (tripIdx + 1) : (type === SpotType.EV_CHARGER ? '⚡' : type === SpotType.PARKING ? 'P' : 'H')}
        </div>
      </div>
    `,
    iconSize: isSelected ? [40, 40] : [32, 32],
    iconAnchor: isSelected ? [20, 40] : [16, 32],
  });
};

const MapResizer = ({ center }: { center: [number, number] }) => {
  const map = useMap();
  useEffect(() => {
    map.flyTo(center, 14, { duration: 1.5 });
  }, [center, map]);
  return null;
};

const MapComponent: React.FC<MapComponentProps> = ({ center, spots, tripSpots, onSpotSelect, selectedSpotId }) => {
  const polylinePositions = useMemo(() => {
    return tripSpots.map(s => [s.lat, s.lng] as [number, number]);
  }, [tripSpots]);

  return (
    <div className="h-full w-full relative">
      <MapContainer center={center} zoom={13} scrollWheelZoom={true} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapResizer center={center} />
        
        {/* Draw Route Polyline */}
        {polylinePositions.length >= 2 && (
          <>
            <Polyline 
              positions={polylinePositions} 
              pathOptions={{ color: '#10b981', weight: 6, opacity: 0.4, lineCap: 'round', dashArray: '1, 12' }} 
            />
            <Polyline 
              positions={polylinePositions} 
              pathOptions={{ color: '#10b981', weight: 3, opacity: 0.8, lineCap: 'round' }} 
            />
          </>
        )}

        {spots.map((spot) => {
          const tripIdx = tripSpots.findIndex(s => s.id === spot.id);
          return (
            <Marker
              key={spot.id}
              position={[spot.lat, spot.lng]}
              icon={createIcon(spot.type, selectedSpotId === spot.id, tripIdx >= 0 ? tripIdx : undefined)}
              eventHandlers={{
                click: () => onSpotSelect(spot),
              }}
            >
              <Popup>
                <div className="p-1 text-center">
                  <h3 className="font-black text-sm text-slate-900">{spot.name}</h3>
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-2">£{(spot.pricePerHour ?? 0).toFixed(2)}/hr</p>
                  <button 
                    onClick={() => onSpotSelect(spot)}
                    className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg font-black text-[10px] uppercase shadow-md hover:bg-indigo-700 transition-all"
                  >
                    Details
                  </button>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
};

export default MapComponent;
