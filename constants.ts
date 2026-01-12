
import { LocationSpot, SpotType, ChargerSpeed, SpotStatus } from './types';

export const UK_CITIES = {
  LONDON: { lat: 51.5074, lng: -0.1278, name: "London" },
  MANCHESTER: { lat: 53.4808, lng: -2.2426, name: "Manchester" },
  BIRMINGHAM: { lat: 52.4862, lng: -1.8904, name: "Birmingham" },
  EDINBURGH: { lat: 55.9533, lng: -3.1883, name: "Edinburgh" }
};

export const MOCK_SPOTS: LocationSpot[] = [
  {
    id: '1',
    name: 'Soho Central Car Park',
    type: SpotType.HYBRID,
    status: SpotStatus.BUSY,
    lat: 51.5134,
    lng: -0.1360,
    pricePerHour: 12.50,
    availability: 0.1,
    address: '21 Soho Square, London W1D 3QP',
    description: 'Central multi-storey. CCTV, valet options.',
    lastUpdated: '2024-03-20T10:00:00Z',
    reliabilityScore: 85,
    reviews: [
      { id: 'r1', author: 'James B.', rating: 5, comment: 'Very convenient location, though expensive.', date: '2024-03-15' },
      { id: 'r2', author: 'Sarah L.', rating: 4, comment: 'Reliable charging speed.', date: '2024-03-18' }
    ],
    restrictions: {
      heightLimit: 1.9,
      isUlez: true,
      isCongestionZone: true,
      isAccessible: true
    },
    chargerInfo: {
      speed: ChargerSpeed.FAST,
      connectors: ['Type 2'],
      pricePerKWh: 0.55,
      reliabilityScore: 4.8,
      isTethered: false
    }
  },
  {
    id: '2',
    name: 'Shell Recharge King\'s Cross',
    type: SpotType.EV_CHARGER,
    status: SpotStatus.OUT_OF_ORDER,
    lat: 51.5300,
    lng: -0.1233,
    pricePerHour: 0,
    availability: 0,
    address: 'Goods Way, London N1C 4UR',
    description: 'Ultra-fast hub. Currently awaiting parts for repair.',
    lastUpdated: '2024-03-20T11:45:00Z',
    reliabilityScore: 45,
    reviews: [
      { id: 'r3', author: 'Tom H.', rating: 1, comment: 'Always broken when I visit!', date: '2024-03-10' }
    ],
    restrictions: {
      isUlez: true,
      isAccessible: true
    },
    chargerInfo: {
      speed: ChargerSpeed.ULTRA_RAPID,
      connectors: ['CCS', 'CHAdeMO'],
      pricePerKWh: 0.79,
      reliabilityScore: 1.2,
      isTethered: true
    }
  },
  {
    id: '3',
    name: 'Ancoats Free Parking',
    type: SpotType.PARKING,
    status: SpotStatus.AVAILABLE,
    lat: 53.4831,
    lng: -2.2356,
    pricePerHour: 0,
    availability: 0.8,
    address: 'Church St, Manchester M4 1PN',
    description: 'Unrestricted street parking. Check local signage.',
    lastUpdated: '2024-03-20T09:30:00Z',
    reliabilityScore: 92,
    reviews: [
      { id: 'r4', author: 'Elena R.', rating: 4, comment: 'Great free spot in the city center.', date: '2024-03-12' }
    ],
    restrictions: {
      maxStayMinutes: 120,
      isAccessible: false
    }
  }
];
