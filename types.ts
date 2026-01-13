
export enum SpotType {
  PARKING = 'PARKING',
  EV_CHARGER = 'EV_CHARGER',
  HYBRID = 'HYBRID'
}

export enum ChargerSpeed {
  ANY = 'Any Speed',
  SLOW = 'Slow (3-7kW)',
  FAST = 'Fast (7-22kW)',
  RAPID = 'Rapid (50kW+)',
  ULTRA_RAPID = 'Ultra-Rapid (150kW+)'
}

export enum SpotStatus {
  AVAILABLE = 'AVAILABLE',
  BUSY = 'BUSY',
  FULL = 'FULL',
  OUT_OF_ORDER = 'OUT_OF_ORDER',
  MAINTENANCE = 'MAINTENANCE',
  UNKNOWN = 'UNKNOWN'
}

export interface Review {
  id: string;
  author: string;
  rating: number;
  comment: string;
  date: string;
}

export interface LocationSpot {
  id: string;
  name: string;
  type: SpotType;
  status: SpotStatus;
  lat: number;
  lng: number;
  pricePerHour: number;
  availability: number;
  address: string;
  description: string;
  lastUpdated: string;
  reliabilityScore: number;
  reviews: Review[];
  isInUlez?: boolean;
  restrictions?: {
    heightLimit?: number;
    isUlez?: boolean;
    isCongestionZone?: boolean;
    isAccessible?: boolean;
    maxStayMinutes?: number;
    isCovered?: boolean;
  };
  chargerInfo?: {
    speed: ChargerSpeed;
    connectors: string[];
    pricePerKWh: number;
    reliabilityScore: number;
    isTethered: boolean;
    provider?: string;
  };
  distance?: number;
}

export interface UserPreferences {
  maxPricePerHour: number;
  preferredChargerSpeed: ChargerSpeed;
  requireAccessible: boolean;
  requireCovered: boolean;
  onlyAvailable: boolean;
}

export interface AppNotification {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface MediaItem {
  type: 'image' | 'video' | 'audio';
  url: string;
  base64?: string;
}

export type AIMode = 'CHAT' | 'LIVE' | 'VISION' | 'VIDEO' | 'GENERATE' | 'EDIT';

export interface MultiModalMessage {
  role: 'user' | 'model';
  text: string;
  sources?: any[];
  media?: MediaItem[];
  audioUrl?: string;
  videoUrl?: string;
  isThinking?: boolean;
}
