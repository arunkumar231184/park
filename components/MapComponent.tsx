
import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { LocationSpot, SpotType } from '../types';

interface MapComponentProps {
  center: [number, number];
  spots: LocationSpot[];
  onSpotSelect: (spot: LocationSpot) => void;
  selectedSpotId?: string;
}

// Custom markers
const createIcon = (type: SpotType, isSelected: boolean) => {
  const color = type === SpotType.EV_CHARGER ? '#10b981' : type === SpotType.PARKING ? '#3b82f6' : '#8b5cf6';
  const size = isSelected ? 'w-10 h-10' : 'w-8 h-8';
  
  return L.divIcon({
    className: 'custom-div-icon',
    html: `
      <div class="flex items-center justify-center ${size} rounded-full bg-white shadow-lg border-2" style="border-color: ${color}">
        <div class="w-full h-full rounded-full flex items-center justify-center text-white" style="background-color: ${color}">
          ${type === SpotType.EV_CHARGER ? '⚡' : type === SpotType.PARKING ? 'P' : 'H'}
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

const MapComponent: React.FC<MapComponentProps> = ({ center, spots, onSpotSelect, selectedSpotId }) => {
  return (
    <div className="h-full w-full relative">
      <MapContainer center={center} zoom={13} scrollWheelZoom={true} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapResizer center={center} />
        {spots.map((spot) => (
          <Marker
            key={spot.id}
            position={[spot.lat, spot.lng]}
            icon={createIcon(spot.type, selectedSpotId === spot.id)}
            eventHandlers={{
              click: () => onSpotSelect(spot),
            }}
          >
            <Popup>
              <div className="p-1">
                <h3 className="font-bold text-sm">{spot.name}</h3>
                <p className="text-xs text-gray-500">£{(spot.pricePerHour ?? 0).toFixed(2)}/hr</p>
                <button 
                  onClick={() => onSpotSelect(spot)}
                  className="mt-2 text-blue-600 font-semibold text-xs hover:underline"
                >
                  View Details
                </button>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
};

export default MapComponent;
