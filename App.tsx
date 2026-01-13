
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { 
  Search, Map as MapIcon, Zap, Navigation, Clock, Info, 
  ChevronRight, X, MessageSquare, Compass, 
  Loader2, MapPin, RefreshCcw, WifiOff, CheckCircle2, 
  Mic, MicOff, Camera, Video, Wand2, Image as ImageIcon,
  Volume2, Filter, Plus, Trash2, ListOrdered, Route, Car,
  List, CloudDownload, CloudOff, Globe, Wifi, AlertTriangle, ShieldAlert,
  Timer, Footprints
} from 'lucide-react';
import MapComponent from './components/MapComponent';
import { LocationSpot, SpotType, SpotStatus, UserPreferences, ChargerSpeed, AppNotification, AIMode, MultiModalMessage } from './types';
import { MOCK_SPOTS, UK_CITIES } from './constants';
import * as Gemini from './services/geminiService';
import * as Offline from './services/offlineService';

const SkeletonCard = () => (
  <div className="w-full p-5 rounded-[24px] border border-slate-100 bg-white animate-pulse">
    <div className="flex justify-between items-start mb-4">
      <div className="h-4 bg-slate-200 rounded-full w-2/3"></div>
      <div className="h-4 bg-slate-200 rounded w-1/4"></div>
    </div>
    <div className="space-y-2">
      <div className="h-3 bg-slate-100 rounded w-full"></div>
      <div className="h-3 bg-slate-100 rounded w-1/2"></div>
    </div>
  </div>
);

const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 3958.8; // Radius of the Earth in miles
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const App: React.FC = () => {
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isDownloading, setIsDownloading] = useState(false);
  const [lastSearchedLocation, setLastSearchedLocation] = useState<string | null>(null);
  
  const [selectedSpot, setSelectedSpot] = useState<LocationSpot | null>(null);
  const [currentCenter, setCurrentCenter] = useState<[number, number]>([UK_CITIES.LONDON.lat, UK_CITIES.LONDON.lng]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [aiMode, setAiMode] = useState<AIMode>('CHAT');
  const [showPrefs, setShowPrefs] = useState(false);
  const [aiHistory, setAiHistory] = useState<MultiModalMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [spots, setSpots] = useState<LocationSpot[]>(MOCK_SPOTS);
  const [activeFilter, setActiveFilter] = useState<'all' | SpotType>('all');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [refreshingSpots, setRefreshingSpots] = useState<Set<string>>(new Set());
  
  const [tripSpots, setTripSpots] = useState<LocationSpot[]>([]);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [showTripPlanner, setShowTripPlanner] = useState(false);

  const [isLive, setIsLive] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const isLiveRef = useRef(false);
  const liveSessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  const [uploadedMedia, setUploadedMedia] = useState<{data: string, type: string} | null>(null);
  const [genAspectRatio, setGenAspectRatio] = useState('1:1');

  const [preferences, setPreferences] = useState<UserPreferences>({
    maxPricePerHour: 20,
    preferredChargerSpeed: ChargerSpeed.ANY,
    requireAccessible: false,
    requireCovered: false,
    onlyAvailable: false,
  });

  // Calculate distances for initial mock data
  useEffect(() => {
    setSpots(prev => prev.map(spot => ({
      ...spot,
      distance: calculateDistance(currentCenter[0], currentCenter[1], spot.lat, spot.lng)
    })));
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      addNotification('success', "Back online! Live data enabled.");
    };
    const handleOffline = () => {
      setIsOnline(false);
      addNotification('warning', "Offline mode active. Accessing cached data.");
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const addNotification = useCallback((type: AppNotification['type'], message: string) => {
    const id = Math.random().toString(36).substr(2, 9);
    setNotifications(prev => [...prev, { id, type, message }]);
    setTimeout(() => setNotifications(prev => prev.filter(n => n.id !== id)), 5000);
  }, []);

  const performSearch = async (query: string) => {
    if (!query.trim()) return;
    setIsSearching(true);
    setSearchQuery(query);
    setSelectedSpot(null);
    setMobileView('list');

    try {
      if (!navigator.onLine) {
        // Offline Search Logic
        const cached = await Offline.getOfflineArea(query.toLowerCase());
        if (cached) {
          setCurrentCenter([cached.lat, cached.lng]);
          setSpots(cached.spots);
          setLastSearchedLocation(cached.id);
          addNotification('info', `Using offline data for ${cached.id}`);
        } else {
          // Fallback: search all offline areas for matches
          const allCached = await Offline.getAllOfflineAreas();
          const match = allCached.find(c => c.id.includes(query.toLowerCase()) || query.toLowerCase().includes(c.id));
          if (match) {
            setCurrentCenter([match.lat, match.lng]);
            setSpots(match.spots);
            setLastSearchedLocation(match.id);
            addNotification('info', `Matching offline data found for ${match.id}`);
          } else {
            setSpots([]);
            addNotification('error', "No offline data found for this location.");
          }
        }
      } else {
        // Online Search Logic
        const parsed = await Gemini.parseLocationRequest(query);
        if (parsed && typeof parsed.latitude === 'number' && !isNaN(parsed.latitude) && typeof parsed.longitude === 'number' && !isNaN(parsed.longitude)) {
          const searchLat = parsed.latitude;
          const searchLng = parsed.longitude;
          setCurrentCenter([searchLat, searchLng]);
          
          const discovered = await Gemini.findSpotsAtLocation(parsed.locationName || query, searchLat, searchLng, preferences);
          
          if (discovered && discovered.length > 0) {
            const withDistances = discovered.map(spot => ({
              ...spot,
              distance: calculateDistance(searchLat, searchLng, spot.lat, spot.lng),
              reviews: spot.reviews || []
            })).sort((a, b) => (a.distance || 0) - (b.distance || 0));

            setSpots(withDistances);
            setLastSearchedLocation(parsed.locationName?.toLowerCase() || query.toLowerCase());
            addNotification('success', `Found ${discovered.length} locations near ${parsed.locationName}`);
          } else {
            setSpots([]); 
            addNotification('warning', "No specific spots found in this area.");
          }
        } else {
          addNotification('error', "Location not recognized or coordinates invalid.");
        }
      }
    } catch (error) { 
      addNotification('error', "Search failed."); 
    }
    setIsSearching(false);
  };

  const handleDownloadArea = async () => {
    if (!lastSearchedLocation || spots.length === 0) {
      addNotification('warning', "Search for a location first to download.");
      return;
    }
    setIsDownloading(true);
    try {
      await Offline.saveAreaToOffline({
        id: lastSearchedLocation,
        lat: currentCenter[0],
        lng: currentCenter[1],
        spots: spots,
        timestamp: Date.now()
      });
      addNotification('success', `${lastSearchedLocation} saved for offline use.`);
    } catch (e) {
      addNotification('error', "Failed to download area data.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await performSearch(searchQuery);
  };

  const toggleTripSpot = useCallback((spot: LocationSpot, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setTripSpots(prev => {
      const isAlreadyIn = prev.some(s => s.id === spot.id);
      if (isAlreadyIn) {
        addNotification('info', `Removed ${spot.name} from trip`);
        return prev.filter(s => s.id !== spot.id);
      } else {
        addNotification('success', `Added ${spot.name} to trip`);
        setShowTripPlanner(true);
        return [...prev, spot];
      }
    });
  }, [addNotification]);

  const optimizeRoute = async () => {
    if (tripSpots.length < 2) {
      addNotification('warning', "Add at least 2 spots to optimize a route.");
      return;
    }
    setIsOptimizing(true);
    try {
      const optimizedOrder = await Gemini.optimizeRouteOrder(tripSpots, { lat: currentCenter[0], lng: currentCenter[1] });
      if (optimizedOrder && optimizedOrder.length === tripSpots.length) {
        const reordered = optimizedOrder.map((idx: number) => tripSpots[idx]);
        setTripSpots(reordered);
        addNotification('success', "Route optimized by Gemini!");
      } else {
        addNotification('error', "Could not optimize route automatically.");
      }
    } catch (e) {
      addNotification('error', "Optimization failed.");
    }
    setIsOptimizing(false);
  };

  const stopLive = useCallback(() => {
    if (liveSessionRef.current) {
      liveSessionRef.current.session.close();
      if (liveSessionRef.current.stream) {
        liveSessionRef.current.stream.getTracks().forEach((t: any) => t.stop());
      }
      if (liveSessionRef.current.processor) {
        liveSessionRef.current.processor.disconnect();
      }
      liveSessionRef.current = null;
    }
    setIsLive(false);
    isLiveRef.current = false;
    setVoiceTranscript('');
    addNotification('info', "Voice mode ended.");
  }, [addNotification]);

  const startLive = async () => {
    if (!isOnline) {
      addNotification('error', "Voice mode requires an active connection.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      if (inputCtx.state === 'suspended') await inputCtx.resume();
      audioContextRef.current = inputCtx;
      
      const session = Gemini.connectLive({
        onTranscript: (text, isUser) => {
          if (isUser) setVoiceTranscript(text);
          setAiHistory(prev => [...prev, { role: isUser ? 'user' : 'model', text: text }]);
        },
        onSearchRequest: (query) => {
          performSearch(query);
          setTimeout(stopLive, 1000);
        },
        onAddTripRequest: (spotName) => {
          const matchedSpot = spots.find(s => s.name.toLowerCase().includes(spotName.toLowerCase()));
          if (matchedSpot) {
            toggleTripSpot(matchedSpot);
          } else {
            addNotification('warning', `Could not find "${spotName}" in current results.`);
          }
        },
        onOptimizeRequest: () => {
          optimizeRoute();
        },
        onStopRequest: () => {
          stopLive();
        },
        onError: (errorMsg) => {
          addNotification('error', errorMsg);
          stopLive();
        }
      });
      
      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      
      processor.onaudioprocess = (e) => {
        if (isLiveRef.current) {
          session.sendAudio(e.inputBuffer.getChannelData(0));
        }
      };
      
      source.connect(processor);
      processor.connect(inputCtx.destination);
      
      liveSessionRef.current = { session, stream, processor };
      setIsLive(true);
      isLiveRef.current = true;
      addNotification('info', "Voice Mode active. Speak your command.");
    } catch (e) { 
      addNotification('error', "Mic access required for Voice Mode."); 
    }
  };

  const handleRefreshSpot = async (spot: LocationSpot, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!isOnline) {
      addNotification('warning', "Connection required for live updates.");
      return;
    }
    if (refreshingSpots.has(spot.id)) return;
    setRefreshingSpots(prev => new Set(prev).add(spot.id));
    const result = await Gemini.refreshSpotStatus(spot);
    if (result) {
      setSpots(prev => prev.map(s => s.id === spot.id ? { ...s, ...result, lastUpdated: new Date().toISOString() } : s));
      addNotification('success', `Updated ${spot.name}`);
    } else {
      addNotification('error', `Update failed for ${spot.name}`);
    }
    setRefreshingSpots(prev => {
      const next = new Set(prev);
      next.delete(spot.id);
      return next;
    });
  };

  const playTTS = async (text: string) => {
    if (!isOnline) {
      addNotification('warning', "TTS requires connection.");
      return;
    }
    const buffer = await Gemini.textToSpeech(text);
    if (buffer) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    } else {
      addNotification('error', "TTS generation failed.");
    }
  };

  const runMultimodalCommand = async (text: string) => {
    if (!isOnline) {
      addNotification('error', "AI features require connection.");
      return;
    }
    if (!text.trim() && !uploadedMedia) return;
    
    setAiLoading(true);
    setAiHistory(prev => [...prev, { role: 'user', text }]);

    try {
      let responseText = "";
      let mediaResponse: any = null;

      switch (aiMode) {
        case 'CHAT':
          const result = await Gemini.getProAdvice(text, aiHistory);
          responseText = result.text;
          break;
        case 'VISION':
          if (!uploadedMedia) {
            responseText = "Please upload an image first for Vision mode analysis.";
          } else {
            responseText = await Gemini.analyzeMedia(text, uploadedMedia.data, uploadedMedia.type) || "Failed to analyze media.";
          }
          break;
        case 'GENERATE':
          const imgUrl = await Gemini.generateImage(text, genAspectRatio);
          if (imgUrl) {
            responseText = "Generated image based on your prompt:";
            mediaResponse = { type: 'image', url: imgUrl };
          } else {
            responseText = "Image generation failed.";
          }
          break;
        case 'VIDEO':
          const videoUrl = await Gemini.generateVideo(text, uploadedMedia?.data, genAspectRatio === '9:16');
          if (videoUrl) {
            responseText = "Generated video based on your prompt:";
            mediaResponse = { type: 'video', url: videoUrl };
          } else {
            responseText = "Video generation failed.";
          }
          break;
        default:
          responseText = "This mode is not currently configured for direct commands.";
      }

      setAiHistory(prev => [...prev, { 
        role: 'model', 
        text: responseText, 
        media: mediaResponse ? [mediaResponse] : undefined 
      }]);
    } catch (e) {
      addNotification('error', "AI assistant encountered an error.");
    } finally {
      setAiLoading(false);
    }
  };

  const filteredSpots = useMemo(() => {
    return spots.filter(spot => {
      if (activeFilter !== 'all') {
        if (activeFilter === SpotType.EV_CHARGER) {
          if (spot.type !== SpotType.EV_CHARGER && spot.type !== SpotType.HYBRID) return false;
        } else if (activeFilter === SpotType.PARKING) {
          if (spot.type !== SpotType.PARKING && spot.type !== SpotType.HYBRID) return false;
        } else if (activeFilter === SpotType.HYBRID) {
          if (spot.type !== SpotType.HYBRID) return false;
        }
      }
      if (preferences.preferredChargerSpeed !== ChargerSpeed.ANY) {
        if (!spot.chargerInfo || spot.chargerInfo.speed !== preferences.preferredChargerSpeed) return false;
      }
      if (spot.pricePerHour > preferences.maxPricePerHour) return false;
      if (preferences.onlyAvailable && spot.status !== SpotStatus.AVAILABLE) return false;
      if (preferences.requireAccessible && !spot.restrictions?.isAccessible) return false;
      if (preferences.requireCovered && !spot.restrictions?.isCovered) return false;
      return true;
    });
  }, [spots, activeFilter, preferences]);

  const spotCounts = useMemo(() => ({
    all: spots.length,
    ev: spots.filter(s => s.type === SpotType.EV_CHARGER || s.type === SpotType.HYBRID).length,
    parking: spots.filter(s => s.type === SpotType.PARKING || s.type === SpotType.HYBRID).length,
    hybrid: spots.filter(s => s.type === SpotType.HYBRID).length
  }), [spots]);

  return (
    <div className="flex flex-col md:flex-row h-screen w-full bg-slate-50 overflow-hidden font-sans">
      {/* Network Status Header Overlay */}
      {!isOnline && (
        <div className="fixed top-0 inset-x-0 z-[105] bg-amber-500 text-white text-[10px] font-black uppercase tracking-widest py-1 flex items-center justify-center gap-2">
          <WifiOff size={12} /> Offline Mode - Accessing Saved Data
        </div>
      )}

      {/* Notifications */}
      <div className={`fixed ${!isOnline ? 'top-10' : 'top-4'} left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 w-full max-w-[90%] md:max-w-sm pointer-events-none`}>
        {notifications.map(n => (
          <div key={n.id} className={`pointer-events-auto p-4 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 ${n.type === 'error' ? 'bg-rose-600 text-white' : 'bg-indigo-600 text-white'}`}>
            <Info size={18} /> <span className="text-sm font-bold">{n.message}</span>
            <button onClick={() => setNotifications(prev => prev.filter(x => x.id !== n.id))} className="ml-auto opacity-70 p-1"><X size={16} /></button>
          </div>
        ))}
      </div>

      {/* Main Container - Results / Search */}
      <div className={`w-full md:w-80 lg:w-[400px] h-full bg-white shadow-2xl flex flex-col z-20 border-r border-slate-200 transition-all duration-300 ${mobileView === 'map' ? 'hidden md:flex' : 'flex'}`}>
        {/* Header - Optimized for touch */}
        <div className="p-5 md:p-6 bg-gradient-to-br from-indigo-700 to-blue-800 text-white shrink-0">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/20 rounded-xl backdrop-blur-md"><Zap className="text-yellow-400 fill-yellow-400 w-5 h-5 md:w-6 md:h-6" /></div>
              <h1 className="text-xl md:text-2xl font-black uppercase tracking-tighter">Park & Charge</h1>
            </div>
            <div className="flex gap-2">
              <button 
                onClick={handleDownloadArea} 
                disabled={!isOnline || isDownloading || spots.length === 0}
                className={`p-2 rounded-xl transition-all relative ${isDownloading ? 'bg-amber-500 text-white' : 'bg-white/10 hover:bg-white/20'} disabled:opacity-20`}
                title="Download current search area for offline use"
              >
                {isDownloading ? <Loader2 size={20} className="animate-spin" /> : <CloudDownload size={20} />}
              </button>
              <button onClick={() => setShowTripPlanner(!showTripPlanner)} className={`p-2 rounded-xl transition-all relative ${showTripPlanner ? 'bg-emerald-500 text-white' : 'bg-white/10 hover:bg-white/20'}`}>
                <Route size={20} />
                {tripSpots.length > 0 && <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-400 text-[8px] font-black text-white flex items-center justify-center rounded-full border border-indigo-700">{tripSpots.length}</span>}
              </button>
              <button onClick={() => setShowPrefs(true)} className="p-2 bg-white/10 rounded-xl hover:bg-white/20 transition-all"><Filter size={20} /></button>
            </div>
          </div>
          
          <form onSubmit={handleSearch} className="relative group">
            <input
              type="text" value={isLive ? (voiceTranscript || "Listening...") : searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isOnline ? "Search UK locations..." : "Search saved locations..."}
              className={`w-full bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl py-3.5 md:py-4 px-5 pl-12 pr-12 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-yellow-400/50 transition-all ${isLive ? 'ring-4 ring-emerald-400/50 shadow-[0_0_20px_rgba(52,211,153,0.3)]' : ''}`}
            />
            {isSearching ? <Loader2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 animate-spin opacity-50" /> : <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 opacity-50" />}
            <button type="button" onClick={isLive ? stopLive : startLive} className={`absolute right-3 md:right-4 top-1/2 -translate-y-1/2 p-2 rounded-xl transition-all ${isLive ? 'bg-emerald-500 text-white scale-110 shadow-lg' : 'bg-white/10 text-white hover:bg-white/20'} ${!isOnline ? 'hidden' : ''}`}>
              {isLive ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          </form>
        </div>

        {/* Filters and List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 relative scroll-smooth no-scrollbar">
          {/* Trip Planner Overlay */}
          {showTripPlanner && (
            <div className="absolute inset-0 z-30 bg-white flex flex-col animate-in slide-in-from-left duration-300">
               <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                 <h3 className="font-black uppercase tracking-widest text-sm text-slate-800 flex items-center gap-2"><Route size={18} className="text-emerald-500" /> Trip Planner</h3>
                 <button onClick={() => setShowTripPlanner(false)} className="p-2 hover:bg-slate-100 rounded-full transition-all"><X size={20} /></button>
               </div>
               <div className="flex-1 overflow-y-auto p-4 space-y-3">
                 {tripSpots.length === 0 ? (
                   <div className="py-20 text-center opacity-30 flex flex-col items-center"><MapIcon size={48} className="mb-4" /><p className="font-black uppercase text-xs">Your trip is empty</p></div>
                 ) : (
                   tripSpots.map((spot, idx) => (
                     <div key={spot.id} className="flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-100 group">
                       <div className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] font-black shrink-0">{idx + 1}</div>
                       <div className="flex-1 min-w-0 text-left"><p className="text-xs font-bold truncate text-slate-900">{spot.name}</p></div>
                       <button onClick={(e) => toggleTripSpot(spot, e)} className="p-2 text-slate-300 hover:text-rose-500 transition-all md:group-hover:opacity-100 opacity-100"><Trash2 size={16} /></button>
                     </div>
                   ))
                 )}
               </div>
               <div className="p-5 border-t border-slate-100 space-y-3">
                 <button disabled={tripSpots.length < 2 || isOptimizing} onClick={optimizeRoute} className="w-full bg-emerald-500 text-white py-4 rounded-2xl font-black shadow-lg shadow-emerald-200 hover:bg-emerald-600 transition-all flex items-center justify-center gap-2 disabled:opacity-40">
                   {isOptimizing ? <Loader2 className="animate-spin" size={18} /> : <ListOrdered size={18} />}
                   {isOptimizing ? 'Optimizing...' : 'Optimize Sequence'}
                 </button>
               </div>
            </div>
          )}

          {/* Quick Filters */}
          <div className="flex items-center justify-between px-1 shrink-0">
            <div className="flex gap-2 pb-1 overflow-x-auto no-scrollbar scroll-smooth">
              {[
                { id: 'all', label: 'All', count: spotCounts.all },
                { id: SpotType.EV_CHARGER, label: 'EV', count: spotCounts.ev },
                { id: SpotType.PARKING, label: 'Parking', count: spotCounts.parking },
                { id: SpotType.HYBRID, label: 'Hybrid', count: spotCounts.hybrid }
              ].map(tab => (
                <button 
                  key={tab.id} 
                  onClick={() => setActiveFilter(tab.id as any)} 
                  className={`px-4 py-2.5 rounded-2xl text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-2 whitespace-nowrap ${activeFilter === tab.id ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg' : 'bg-white text-slate-500 hover:border-indigo-300'}`}
                >
                  {tab.label}
                  <span className={`px-1.5 py-0.5 rounded-full text-[8px] ${activeFilter === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-400'}`}>{tab.count}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Results List */}
          <div className="space-y-3 pb-24 md:pb-0">
            {isSearching ? (
              <><SkeletonCard /><SkeletonCard /><SkeletonCard /></>
            ) : filteredSpots.length === 0 ? (
              <div className="py-20 text-center opacity-40 flex flex-col items-center">
                {isOnline ? <WifiOff className="mb-4" size={48} /> : <CloudOff className="mb-4" size={48} />}
                <p className="font-bold">{isOnline ? "No spots found in this area" : "No matching offline data"}</p>
                {isOnline && <button onClick={() => performSearch("London")} className="mt-4 text-indigo-600 text-xs font-black uppercase">Try London</button>}
              </div>
            ) : (
              filteredSpots.map(spot => (
                <button 
                  key={spot.id} 
                  onClick={() => { setSelectedSpot(spot); setCurrentCenter([spot.lat, spot.lng]); setMobileView('map'); }} 
                  className={`w-full relative text-left p-4 md:p-5 rounded-[28px] border transition-all group active:scale-[0.98] ${selectedSpot?.id === spot.id ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/10' : 'bg-white border-slate-100 hover:shadow-lg'}`}
                >
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-bold text-slate-900 pr-8 leading-tight truncate text-base">{spot.name}</h3>
                    <button onClick={(e) => toggleTripSpot(spot, e)} className={`p-2 rounded-xl transition-all ${tripSpots.some(s => s.id === spot.id) ? 'bg-emerald-500 text-white scale-110 shadow-lg' : 'bg-slate-100 text-slate-400 hover:bg-emerald-100 hover:text-emerald-600'}`}>
                      {tripSpots.some(s => s.id === spot.id) ? <CheckCircle2 size={18} /> : <Plus size={18} />}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mb-3">
                    {spot.type === SpotType.HYBRID ? (
                      <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-purple-100 text-purple-600 flex items-center gap-1"><Zap size={10} /> <Car size={10} /> HYBRID</span>
                    ) : (
                      <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${spot.type === SpotType.EV_CHARGER ? 'bg-emerald-100 text-emerald-600' : 'bg-blue-100 text-blue-600'}`}>{spot.type}</span>
                    )}
                    {spot.isInUlez && (
                      <span className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border border-rose-200 text-rose-500 bg-rose-50 flex items-center gap-1"><AlertTriangle size={10} /> ULEZ</span>
                    )}
                    {spot.distance !== undefined && <span className="text-[10px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-1"><MapPin size={12} /> {spot.distance.toFixed(1)} mi</span>}
                  </div>
                  <div className="flex items-center justify-between mt-auto">
                    <div className="flex items-center gap-4">
                      <span className="text-[11px] font-bold text-slate-400 uppercase tracking-tighter flex items-center gap-1.5"><Clock size={14} /> {spot.reliabilityScore}% rel.</span>
                      <span className="text-base font-black text-indigo-600">£{spot.pricePerHour.toFixed(2)}<span className="text-[10px] opacity-60">/hr</span></span>
                    </div>
                    <ChevronRight className="text-slate-200 group-hover:text-indigo-400 transition-colors" size={20} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Bottom Actions - Sidebar Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 grid grid-cols-2 gap-2 shrink-0 hidden md:grid">
          <button onClick={() => { setAiMode('CHAT'); setShowAI(true); }} className={`flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm shadow-lg transition-all ${!isOnline ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`} disabled={!isOnline}>
            <MessageSquare size={16} /> Assistant
          </button>
          <button onClick={isLive ? stopLive : startLive} className={`flex items-center justify-center gap-2 py-3.5 rounded-2xl font-bold text-sm transition-all shadow-lg ${!isOnline ? 'bg-slate-200 text-slate-400 cursor-not-allowed' : isLive ? 'bg-emerald-600 text-white animate-pulse' : 'bg-white text-indigo-600 border border-indigo-200'}`} disabled={!isOnline}>
            {isLive ? <MicOff size={16} /> : <Mic size={16} />} {isLive ? 'Listening...' : 'Voice Mode'}
          </button>
        </div>
      </div>

      {/* Map Area */}
      <div className={`flex-1 relative transition-all duration-300 ${mobileView === 'list' ? 'hidden md:block' : 'block h-full'}`}>
        <MapComponent center={currentCenter} spots={filteredSpots} tripSpots={tripSpots} onSpotSelect={setSelectedSpot} selectedSpotId={selectedSpot?.id} />
        
        {/* Floating Toggle for Mobile */}
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 md:hidden flex items-center gap-2">
          <button 
            onClick={() => setMobileView(mobileView === 'list' ? 'map' : 'list')}
            className="flex items-center gap-2 bg-indigo-600 text-white px-6 py-4 rounded-full shadow-2xl font-black text-sm uppercase tracking-widest active:scale-90 transition-all border-4 border-white"
          >
            {mobileView === 'list' ? <MapIcon size={18} /> : <List size={18} />}
            {mobileView === 'list' ? 'Show Map' : 'Show List'}
          </button>
          {!isOnline && (
            <div className="bg-amber-500 text-white p-4 rounded-full shadow-2xl border-4 border-white">
              <CloudOff size={18} />
            </div>
          )}
        </div>

        {/* Live Assistant Indicator */}
        {isLive && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900/90 backdrop-blur-md text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-4 animate-in slide-in-from-top-4 border border-emerald-500/30 w-[90%] md:w-auto">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="flex gap-1 items-center h-4 shrink-0">
                <div className="w-1.5 h-3 bg-emerald-400 animate-[bounce_0.6s_infinite_0s] rounded-full"></div>
                <div className="w-1.5 h-6 bg-emerald-300 animate-[bounce_0.6s_infinite_0.1s] rounded-full"></div>
                <div className="w-1.5 h-2 bg-emerald-200 animate-[bounce_0.6s_infinite_0.2s] rounded-full"></div>
              </div>
              <div className="flex flex-col overflow-hidden">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400 truncate">Live Voice Assistant</span>
                <span className="text-xs font-bold truncate">{voiceTranscript || "Waiting for command..."}</span>
              </div>
            </div>
            <button onClick={stopLive} className="p-2 bg-white/10 rounded-full hover:bg-rose-500/50 transition-all"><X size={14} /></button>
          </div>
        )}

        {/* Detail Panel */}
        {selectedSpot && (
          <div className="absolute inset-x-0 bottom-0 md:top-6 md:right-6 md:bottom-6 md:left-auto md:w-96 z-30 animate-in slide-in-from-bottom md:slide-in-from-right duration-300">
            <div className="h-[80vh] md:h-full bg-white rounded-t-[40px] md:rounded-[40px] shadow-3xl border border-slate-100 flex flex-col overflow-hidden text-left">
               <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto my-3 md:hidden"></div>
               
               <div className="h-40 md:h-48 bg-slate-200 relative shrink-0">
                 <div className="absolute inset-0 bg-gradient-to-b from-black/40 to-transparent"></div>
                 <button onClick={() => setSelectedSpot(null)} className="absolute top-4 right-4 p-2 bg-black/30 rounded-full text-white backdrop-blur-sm hover:bg-black/50 transition-all"><X size={20} /></button>
                 <div className="absolute bottom-6 left-6 text-white text-left pr-4">
                   <h2 className="text-xl md:text-2xl font-black leading-tight drop-shadow-lg">{selectedSpot.name}</h2>
                   <p className="text-[10px] md:text-xs font-bold opacity-90 truncate flex items-center gap-1"><MapPin size={10} /> {selectedSpot.address}</p>
                 </div>
               </div>

               <div className="flex-1 p-6 md:p-8 overflow-y-auto space-y-6 scrollbar-hide">
                 {selectedSpot.isInUlez && (
                   <div className="p-4 bg-rose-50 border border-rose-100 rounded-3xl flex items-center gap-4 text-rose-700">
                     <ShieldAlert size={32} className="shrink-0 text-rose-500" />
                     <div className="text-left">
                       <p className="text-[11px] font-black uppercase tracking-widest leading-none mb-1">ULEZ Zone Warning</p>
                       <p className="text-xs font-medium leading-tight">This location is within the London Ultra Low Emission Zone. Daily charges may apply.</p>
                     </div>
                   </div>
                 )}

                 <div className="flex items-center justify-between">
                   <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-widest text-left">Facility Details</h4>
                   <div className="flex gap-2">
                     <button onClick={(e) => toggleTripSpot(selectedSpot, e)} className={`p-3 rounded-2xl shadow-sm transition-all ${tripSpots.some(s => s.id === selectedSpot.id) ? 'bg-emerald-500 text-white' : 'bg-slate-50 text-slate-400 hover:text-emerald-600'}`}>
                       {tripSpots.some(s => s.id === selectedSpot.id) ? <CheckCircle2 size={20} /> : <Plus size={20} />}
                     </button>
                     <button onClick={() => handleRefreshSpot(selectedSpot)} className={`p-3 bg-slate-50 rounded-2xl text-slate-400 hover:text-indigo-600 transition-all ${refreshingSpots.has(selectedSpot.id) ? 'animate-spin text-indigo-600' : ''}`} disabled={!isOnline}>
                       <RefreshCcw size={20} />
                     </button>
                   </div>
                 </div>

                 <div className="grid grid-cols-2 gap-3">
                   <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 text-left">
                     <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Hourly Rate</p>
                     <p className="text-xl font-black text-slate-900">£{selectedSpot.pricePerHour.toFixed(2)}</p>
                   </div>
                   <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 text-left">
                     <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Availability</p>
                     <p className={`text-xs font-black uppercase tracking-tighter ${selectedSpot.status === 'AVAILABLE' ? 'text-emerald-600' : 'text-amber-600'}`}>{selectedSpot.status}</p>
                   </div>
                 </div>

                 {/* Travel Time Section */}
                 <div className="p-6 bg-indigo-50/50 rounded-[32px] border border-indigo-100/50 space-y-4">
                    <div className="flex items-center justify-between">
                       <h5 className="text-[10px] font-black uppercase tracking-widest text-indigo-400">Travel Estimates</h5>
                       <span className="text-[10px] font-black text-indigo-600 bg-indigo-100 px-2 py-0.5 rounded-full flex items-center gap-1"><MapPin size={10}/> {selectedSpot.distance?.toFixed(1)} miles</span>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                       <div className="flex items-center gap-3">
                          <div className="p-2 bg-white rounded-xl shadow-sm text-indigo-600"><Car size={16} /></div>
                          <div>
                             <p className="text-[9px] font-black text-slate-400 uppercase">Driving</p>
                             <p className="text-sm font-black text-slate-900">~{Math.round((selectedSpot.distance || 0) * 12)} mins</p>
                          </div>
                       </div>
                       <div className="flex items-center gap-3">
                          <div className="p-2 bg-white rounded-xl shadow-sm text-indigo-600"><Footprints size={16} /></div>
                          <div>
                             <p className="text-[9px] font-black text-slate-400 uppercase">Walking</p>
                             <p className="text-sm font-black text-slate-900">~{Math.round((selectedSpot.distance || 0) * 20)} mins</p>
                          </div>
                       </div>
                    </div>
                 </div>

                 <div className="space-y-3">
                    <p className="text-sm text-slate-600 leading-relaxed text-left">{selectedSpot.description}</p>
                    <button onClick={() => playTTS(`${selectedSpot.name} is ${selectedSpot.distance?.toFixed(1)} miles away. It is currently ${selectedSpot.status.toLowerCase()}. ${selectedSpot.isInUlez ? 'Note: This location is in a ULEZ zone.' : ''}`)} className="w-full flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-indigo-600 border border-indigo-200 py-4 rounded-2xl hover:bg-indigo-50 transition-all disabled:opacity-30" disabled={!isOnline}>
                      <Volume2 size={16} /> Listen to Briefing
                    </button>
                 </div>
               </div>

               <div className="p-6 md:p-8 border-t border-slate-100 bg-slate-50 pb-8 md:pb-8">
                 <button onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${selectedSpot.lat},${selectedSpot.lng}`)} className="w-full bg-slate-900 text-white py-5 rounded-[24px] font-black text-lg flex items-center justify-center gap-3 shadow-xl active:scale-[0.98] transition-all">
                   <Navigation size={24} /> Start Navigation
                 </button>
               </div>
            </div>
          </div>
        )}
      </div>

      {/* Prefs Modal */}
      {showPrefs && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-6">
          <div className="bg-white w-full max-w-md rounded-t-[40px] md:rounded-[40px] p-8 md:p-10 shadow-3xl overflow-y-auto max-h-[90vh] animate-in slide-in-from-bottom md:zoom-in-95 duration-300 text-left">
            <div className="flex justify-between items-center mb-8">
              <h3 className="text-2xl font-black">Preferences</h3>
              <button onClick={() => setShowPrefs(false)} className="p-2 hover:bg-slate-100 rounded-full transition-all"><X size={24} /></button>
            </div>
            <div className="space-y-8">
              <div className="text-left">
                <label className="text-[11px] font-black uppercase tracking-widest text-slate-400 block mb-4">Max Price: £{preferences.maxPricePerHour}/hr</label>
                <input type="range" min="0" max="50" step="1" value={preferences.maxPricePerHour} onChange={(e) => setPreferences({...preferences, maxPricePerHour: parseInt(e.target.value)})} className="w-full accent-indigo-600 h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setPreferences({...preferences, onlyAvailable: !preferences.onlyAvailable})} className={`p-4 rounded-[24px] border-2 font-black text-[10px] uppercase tracking-wider transition-all ${preferences.onlyAvailable ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-100 text-slate-500 hover:border-indigo-200'}`}>Available Only</button>
                <button onClick={() => setPreferences({...preferences, requireAccessible: !preferences.requireAccessible})} className={`p-4 rounded-[24px] border-2 font-black text-[10px] uppercase tracking-wider transition-all ${preferences.requireAccessible ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-slate-100 text-slate-500 hover:border-indigo-200'}`}>Accessible</button>
              </div>
              <button onClick={() => setShowPrefs(false)} className="w-full bg-indigo-600 text-white py-5 rounded-[24px] font-black shadow-xl shadow-indigo-200 active:scale-95 transition-all">Save & Apply</button>
            </div>
          </div>
        </div>
      )}

      {/* AI Hub Modal */}
      {showAI && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-0 md:p-6 backdrop-blur-md bg-slate-900/60">
          <div className="absolute inset-0" onClick={() => setShowAI(false)} />
          <div className="relative w-full h-full md:h-[85vh] md:max-w-4xl bg-white md:rounded-[48px] shadow-3xl flex flex-col md:flex-row overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="w-full md:w-20 bg-slate-900 flex md:flex-col items-center justify-center md:py-8 gap-4 md:gap-6 border-b md:border-b-0 md:border-r border-slate-800 p-4 shrink-0">
              {[
                { id: 'CHAT', icon: <MessageSquare size={20} /> },
                { id: 'VISION', icon: <Camera size={20} /> },
                { id: 'GENERATE', icon: <ImageIcon size={20} /> },
                { id: 'VIDEO', icon: <Video size={20} /> }
              ].map(mode => (
                <button key={mode.id} onClick={() => setAiMode(mode.id as any)} className={`p-3.5 rounded-2xl transition-all ${aiMode === mode.id ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-white'}`}>
                  {mode.icon}
                </button>
              ))}
              <button onClick={() => setShowAI(false)} className="md:hidden ml-auto p-3 text-white bg-white/10 rounded-xl"><X size={20} /></button>
            </div>

            <div className="flex-1 flex flex-col bg-white overflow-hidden text-left">
              <div className="p-6 md:p-8 border-b border-slate-100 flex items-center justify-between shrink-0">
                <div className="text-left">
                  <h3 className="text-xl md:text-2xl font-black text-slate-900">{aiMode} Hub</h3>
                  <p className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">Advanced UK Logistics AI</p>
                </div>
                <button onClick={() => setShowAI(false)} className="hidden md:block p-3 bg-slate-100 rounded-full hover:bg-slate-200 transition-all"><X size={20} /></button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 md:p-10 space-y-6 md:space-y-8 no-scrollbar scroll-smooth">
                {aiHistory.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center opacity-30 text-center space-y-4">
                    <div className="p-8 bg-slate-100 rounded-[48px]"><Wand2 size={48} className="text-indigo-600" /></div>
                    <p className="font-black text-xl">Command the future of logistics</p>
                  </div>
                )}
                {aiHistory.map((msg, i) => (
                  <div key={i} className={`flex gap-4 md:gap-6 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                    <div className={`w-10 h-10 md:w-12 md:h-12 rounded-2xl flex items-center justify-center shrink-0 mt-1 shadow-sm ${msg.role === 'user' ? 'bg-slate-900 text-white' : 'bg-indigo-600 text-white'}`}>
                      {msg.role === 'user' ? <Compass size={20} /> : <Zap size={20} />}
                    </div>
                    <div className={`p-5 md:p-8 rounded-[28px] md:rounded-[32px] text-sm leading-relaxed max-w-[85%] md:max-w-[75%] text-left shadow-sm border ${msg.role === 'user' ? 'bg-slate-900 text-white border-slate-800 rounded-tr-none' : 'bg-white border-slate-100 text-slate-800 rounded-tl-none'}`}>
                      {msg.text}
                      {msg.media?.map((m, mi) => (
                        <div key={mi} className="mt-4 rounded-2xl overflow-hidden border border-slate-200 shadow-md">
                          {m.type === 'image' ? <img src={m.url} className="w-full h-auto" /> : <video src={m.url} controls className="w-full h-auto" />}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {aiLoading && <div className="flex items-center gap-3 text-indigo-600 font-black px-6 py-3 bg-indigo-50 rounded-full w-fit animate-pulse text-xs uppercase tracking-widest"><RefreshCcw className="animate-spin" size={16} /> Processing...</div>}
              </div>

              <div className="p-6 md:p-10 bg-slate-50 border-t border-slate-100">
                <div className="flex gap-3 md:gap-4 bg-white p-2 rounded-full border border-slate-200 shadow-xl overflow-hidden">
                  <input 
                    type="text" 
                    placeholder={`Type a ${aiMode.toLowerCase()} command...`} 
                    className="flex-1 bg-transparent border-none px-6 py-3 md:py-4 font-bold text-slate-700 focus:ring-0 outline-none" 
                    onKeyDown={(e) => { if (e.key === 'Enter') { runMultimodalCommand((e.target as any).value); (e.target as any).value = ''; }}} 
                  />
                  <button onClick={() => { const i = document.querySelector('input[placeholder*="command"]') as any; runMultimodalCommand(i.value); i.value = ''; }} className="p-4 md:p-5 bg-indigo-600 text-white rounded-full shadow-2xl hover:bg-indigo-700 transition-all active:scale-90">
                    <ChevronRight size={24} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
