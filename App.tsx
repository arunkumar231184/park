
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { 
  Search, Map as MapIcon, Zap, Navigation, Clock, Info, 
  CreditCard, ChevronRight, X, MessageSquare, Compass, 
  Loader2, MapPin, AlertTriangle, ShieldCheck, Ruler, 
  Accessibility, ZapOff, RefreshCcw, WifiOff, Flag, CheckCircle2, 
  ExternalLink, Mic, MicOff, Camera, Video, Wand2, Image as ImageIcon,
  Volume2, Play, Eraser, Layers, SlidersHorizontal, Star, MessageCircle,
  Filter
} from 'lucide-react';
import MapComponent from './components/MapComponent';
import { LocationSpot, SpotType, SpotStatus, UserPreferences, ChargerSpeed, AppNotification, AIMode, MultiModalMessage, Review } from './types';
import { MOCK_SPOTS, UK_CITIES } from './constants';
import * as Gemini from './services/geminiService';

const SkeletonCard = () => (
  <div className="w-full p-4 rounded-2xl border border-slate-100 bg-white animate-pulse">
    <div className="flex justify-between items-start mb-4">
      <div className="h-4 bg-slate-200 rounded-full w-2/3"></div>
      <div className="h-4 bg-slate-200 rounded w-1/4"></div>
    </div>
    <div className="space-y-2">
      <div className="h-3 bg-slate-100 rounded w-full"></div>
      <div className="h-3 bg-slate-100 rounded w-1/2"></div>
    </div>
    <div className="flex justify-between mt-4">
      <div className="h-3 bg-slate-200 rounded w-1/4"></div>
      <div className="h-4 bg-indigo-100 rounded w-1/6"></div>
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
  
  // Review Form State
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [newReviewText, setNewReviewText] = useState('');
  const [newReviewRating, setNewReviewRating] = useState(5);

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

    try {
      const parsed = await Gemini.parseLocationRequest(query);
      if (parsed) {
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
          addNotification('success', `Found ${discovered.length} locations near ${parsed.locationName}`);
        } else {
          setSpots([]); 
          addNotification('warning', "No specific spots found in this area.");
        }
      } else {
        addNotification('error', "Location not recognized.");
      }
    } catch (error) { 
      addNotification('error', "Search failed."); 
    }
    setIsSearching(false);
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await performSearch(searchQuery);
  };

  const handleRefreshSpot = async (spot: LocationSpot, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (refreshingSpots.has(spot.id)) return;

    setRefreshingSpots(prev => new Set(prev).add(spot.id));
    const result = await Gemini.refreshSpotStatus(spot);
    if (result) {
      setSpots(prev => prev.map(s => s.id === spot.id ? { ...s, ...result, lastUpdated: new Date().toISOString() } : s));
      addNotification('success', `Status refreshed for ${spot.name}`);
    } else {
      addNotification('error', `Failed to refresh ${spot.name}`);
    }
    setRefreshingSpots(prev => {
      const next = new Set(prev);
      next.delete(spot.id);
      return next;
    });
  };

  const handleRefreshAll = async () => {
    addNotification('info', "Refreshing availability for all spots...");
    for (const spot of filteredSpots.slice(0, 3)) { // Refresh top 3 for speed
      await handleRefreshSpot(spot);
    }
  };

  const handleAddReview = () => {
    if (!selectedSpot || !newReviewText.trim()) return;

    const review: Review = {
      id: Math.random().toString(36).substr(2, 9),
      author: 'Current User',
      rating: newReviewRating,
      comment: newReviewText,
      date: new Date().toISOString().split('T')[0]
    };

    const updatedSpot = {
      ...selectedSpot,
      reviews: [review, ...selectedSpot.reviews]
    };

    setSpots(prev => prev.map(s => s.id === selectedSpot.id ? updatedSpot : s));
    setSelectedSpot(updatedSpot);
    setShowReviewForm(false);
    setNewReviewText('');
    setNewReviewRating(5);
    addNotification('success', 'Review added successfully!');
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
  }, []);

  const startLive = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      if (inputCtx.state === 'suspended') await inputCtx.resume();
      audioContextRef.current = inputCtx;
      
      const session = Gemini.connectLive(
        (text, isUser) => {
          if (isUser) setVoiceTranscript(text);
          setAiHistory(prev => [...prev, { role: isUser ? 'user' : 'model', text: text }]);
        },
        (query) => {
          performSearch(query);
          // Auto-stop after a search command to match search box behavior
          setTimeout(stopLive, 1000);
        },
        (errorMsg) => {
          addNotification('error', errorMsg);
          stopLive();
        }
      );
      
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
      addNotification('info', "Voice search active. Speak your destination.");
    } catch (e) { 
      console.error(e);
      addNotification('error', "Mic access denied or error starting voice mode."); 
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setUploadedMedia({ data: reader.result as string, type: file.type });
      reader.readAsDataURL(file);
    }
  };

  const runMultimodalCommand = async (command: string) => {
    if (!command.trim() && !uploadedMedia) return;
    setAiLoading(true);
    const userMsg: MultiModalMessage = { role: 'user', text: command };
    setAiHistory(prev => [...prev, userMsg]);

    try {
      let resultText = "";
      let mediaResult = null;

      if (aiMode === 'CHAT') {
        const res = await Gemini.getProAdvice(command, aiHistory);
        resultText = res.text;
      } else if (aiMode === 'VISION' && uploadedMedia) {
        resultText = await Gemini.analyzeMedia(command || "Analyze this", uploadedMedia.data.split(',')[1], uploadedMedia.type);
      } else if (aiMode === 'GENERATE') {
        mediaResult = await Gemini.generateImage(command, genAspectRatio);
        resultText = mediaResult ? "Image generated successfully." : "Failed to generate image.";
      } else if (aiMode === 'VIDEO') {
        mediaResult = await Gemini.generateVideo(command, uploadedMedia?.data.split(',')[1], genAspectRatio === '9:16');
        resultText = mediaResult ? "Video ready." : "Video generation failed.";
      }

      setAiHistory(prev => [...prev, { 
        role: 'model', 
        text: resultText,
        media: mediaResult ? [{ type: aiMode === 'VIDEO' ? 'video' : 'image', url: mediaResult }] : undefined
      }]);
    } catch (e) {
      addNotification('error', "AI command failed.");
    }
    setAiLoading(false);
  };

  const playTTS = async (text: string) => {
    const buffer = await Gemini.textToSpeech(text);
    if (buffer) {
      const ctx = new AudioContext();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
    }
  };

  const filteredSpots = useMemo(() => {
    return spots.filter(spot => {
      // Filter by Spot Type (Active Filter)
      if (activeFilter !== 'all') {
        if (activeFilter === SpotType.EV_CHARGER) {
          if (spot.type !== SpotType.EV_CHARGER && spot.type !== SpotType.HYBRID) return false;
        } else if (activeFilter === SpotType.PARKING) {
          if (spot.type !== SpotType.PARKING && spot.type !== SpotType.HYBRID) return false;
        } else if (activeFilter === SpotType.HYBRID) {
          if (spot.type !== SpotType.HYBRID) return false;
        }
      }

      // Filter by Charger Speed
      if (preferences.preferredChargerSpeed !== ChargerSpeed.ANY) {
        if (!spot.chargerInfo || spot.chargerInfo.speed !== preferences.preferredChargerSpeed) {
          return false;
        }
      }

      // Filter by Preferences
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
    <div className="flex h-screen w-full bg-slate-50 overflow-hidden font-sans">
      <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 w-full max-w-sm pointer-events-none">
        {notifications.map(n => (
          <div key={n.id} className={`pointer-events-auto p-4 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-top-4 ${
            n.type === 'error' ? 'bg-rose-600 text-white' : 'bg-indigo-600 text-white'
          }`}>
            <Info size={18} /> <span className="text-sm font-bold">{n.message}</span>
            <button onClick={() => setNotifications(prev => prev.filter(x => x.id !== n.id))} className="ml-auto opacity-70"><X size={16} /></button>
          </div>
        ))}
      </div>

      <div className="w-80 lg:w-[400px] bg-white shadow-2xl flex flex-col z-20 border-r border-slate-200">
        <div className="p-6 bg-gradient-to-br from-indigo-700 to-blue-800 text-white">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-white/20 rounded-lg backdrop-blur-md"><Zap className="text-yellow-400 fill-yellow-400 w-6 h-6" /></div>
              <h1 className="text-2xl font-black uppercase tracking-tighter">Park & Charge</h1>
            </div>
            <button onClick={() => setShowPrefs(true)} className="p-2 bg-white/10 rounded-xl hover:bg-white/20 relative group transition-all">
              <Filter size={20} className="group-hover:scale-110" />
              {(preferences.maxPricePerHour < 20 || preferences.onlyAvailable || preferences.requireAccessible || preferences.preferredChargerSpeed !== ChargerSpeed.ANY) && (
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-yellow-400 border-2 border-indigo-700 rounded-full" />
              )}
            </button>
          </div>
          <form onSubmit={handleSearch} className="relative group">
            <input
              type="text" value={isLive ? (voiceTranscript || "Listening...") : searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search UK locations..."
              className={`w-full bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl py-4 px-5 pl-12 pr-12 text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-yellow-400/50 transition-all ${isLive ? 'ring-2 ring-emerald-400/50' : ''}`}
            />
            {isSearching ? <Loader2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 animate-spin opacity-50" /> : <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 opacity-50" />}
            <button 
              type="button"
              onClick={isLive ? stopLive : startLive}
              className={`absolute right-4 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-all ${isLive ? 'bg-emerald-500 text-white animate-pulse shadow-lg shadow-emerald-500/30' : 'bg-white/10 text-white hover:bg-white/20'}`}
              title="Voice Search"
            >
              {isLive ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
          </form>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="flex items-center justify-between px-1">
            <div className="flex gap-2 pb-1 overflow-x-auto no-scrollbar scroll-smooth">
              {[
                { id: 'all', label: 'All', count: spotCounts.all },
                { id: SpotType.EV_CHARGER, label: 'EV', count: spotCounts.ev },
                { id: SpotType.PARKING, label: 'Parking', count: spotCounts.parking },
                { id: SpotType.HYBRID, label: 'Hybrid', count: spotCounts.hybrid }
              ].map(tab => (
                <button 
                  key={tab.id} onClick={() => setActiveFilter(tab.id as any)}
                  className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-wider border transition-all flex items-center gap-2 whitespace-nowrap ${activeFilter === tab.id ? 'bg-indigo-600 border-indigo-600 text-white shadow-md' : 'bg-white text-slate-500 hover:border-indigo-300'}`}
                >
                  {tab.label}
                  <span className={`px-1.5 py-0.5 rounded-full text-[8px] ${activeFilter === tab.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-400'}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            {filteredSpots.length > 0 && (
              <button onClick={handleRefreshAll} className="p-2 text-slate-400 hover:text-indigo-600 transition-colors shrink-0" title="Refresh all results">
                <RefreshCcw size={16} />
              </button>
            )}
          </div>

          <div className="space-y-3">
            {isSearching ? (
              <>
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </>
            ) : filteredSpots.length === 0 ? (
              <div className="py-20 text-center opacity-40">
                <WifiOff className="mx-auto mb-4" size={48} />
                <p className="font-bold">No spots match criteria</p>
                <p className="text-xs">Try searching a different area or adjusting filters</p>
              </div>
            ) : (
              filteredSpots.map(spot => (
                <button
                  key={spot.id} onClick={() => { setSelectedSpot(spot); setCurrentCenter([spot.lat, spot.lng]); }}
                  className={`w-full relative text-left p-4 rounded-2xl border transition-all ${selectedSpot?.id === spot.id ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/10' : 'bg-white border-slate-100 hover:shadow-lg'}`}
                >
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-bold text-slate-900 pr-8 leading-tight truncate">{spot.name}</h3>
                    <div className="flex items-center gap-1">
                      <span className={`text-[9px] px-2 py-1 rounded font-black uppercase tracking-widest shrink-0 ${
                        spot.status === SpotStatus.AVAILABLE ? 'bg-emerald-100 text-emerald-700' : 
                        spot.status === SpotStatus.BUSY ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                      }`}>{spot.status}</span>
                      <button 
                        onClick={(e) => handleRefreshSpot(spot, e)}
                        className={`p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-indigo-600 transition-all ${refreshingSpots.has(spot.id) ? 'animate-spin text-indigo-600' : ''}`}
                      >
                        <RefreshCcw size={12} />
                      </button>
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`text-[8px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${
                      spot.type === SpotType.EV_CHARGER ? 'bg-emerald-100 text-emerald-600' : 
                      spot.type === SpotType.PARKING ? 'bg-blue-100 text-blue-600' : 'bg-purple-100 text-purple-600'
                    }`}>
                      {spot.type}
                    </span>
                    {spot.chargerInfo && (
                      <span className="text-[8px] font-black uppercase tracking-widest bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded flex items-center gap-1">
                        <Zap size={8} className="fill-current" /> {spot.chargerInfo.speed.split(' ')[0]}
                      </span>
                    )}
                    {spot.distance !== undefined && (
                      <span className="text-[9px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-1">
                        <MapPin size={10} /> {spot.distance.toFixed(1)} mi
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between mt-auto">
                     <div className="flex items-center gap-3">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter"><Clock size={12} className="inline mr-1" /> {spot.reliabilityScore}%</span>
                        <span className="text-sm font-black text-indigo-600">£{spot.pricePerHour.toFixed(2)}/hr</span>
                     </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-100 grid grid-cols-2 gap-2">
          <button onClick={() => { setAiMode('CHAT'); setShowAI(true); }} className="flex items-center justify-center gap-2 bg-indigo-600 text-white py-3 rounded-2xl font-bold text-sm shadow-lg hover:bg-indigo-700"><MessageSquare size={16} /> Assistant</button>
          <button onClick={isLive ? stopLive : startLive} className={`flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm transition-all shadow-lg ${isLive ? 'bg-emerald-600 text-white animate-pulse ring-4 ring-emerald-200' : 'bg-white text-indigo-600 border border-indigo-200 hover:bg-indigo-50'}`}>
            {isLive ? <MicOff size={16} /> : <Mic size={16} />} {isLive ? 'End Voice' : 'Voice Mode'}
          </button>
        </div>
      </div>

      <div className="flex-1 relative">
        <MapComponent center={currentCenter} spots={filteredSpots} onSpotSelect={setSelectedSpot} selectedSpotId={selectedSpot?.id} />
        
        {isLive && (
          <div className="absolute top-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/90 backdrop-blur-md text-white px-8 py-4 rounded-full shadow-2xl flex items-center gap-4 animate-in slide-in-from-top-4 border border-emerald-500/30">
            <div className="flex items-center gap-3">
              <div className="flex gap-1 items-center h-4">
                <div className="w-1.5 h-3 bg-emerald-400 animate-[bounce_0.6s_infinite_0s] rounded-full"></div>
                <div className="w-1.5 h-6 bg-emerald-300 animate-[bounce_0.6s_infinite_0.1s] rounded-full"></div>
                <div className="w-1.5 h-2 bg-emerald-200 animate-[bounce_0.6s_infinite_0.2s] rounded-full"></div>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-400 mb-0.5">Voice Assistant</span>
                <span className="text-sm font-bold truncate max-w-[200px]">{voiceTranscript || "Waiting for command..."}</span>
              </div>
            </div>
            <button onClick={stopLive} className="p-2 bg-white/10 rounded-full hover:bg-rose-500/50 transition-all group">
              <X size={16} className="group-hover:rotate-90 transition-transform" />
            </button>
          </div>
        )}

        {selectedSpot && (
          <div className="absolute top-6 right-6 bottom-6 w-96 z-30 animate-in slide-in-from-right duration-300">
            <div className="h-full bg-white rounded-[40px] shadow-2xl border border-slate-100 flex flex-col overflow-hidden">
               <div className="h-48 bg-slate-200 relative">
                  <div className="absolute inset-0 bg-gradient-to-b from-black/40 to-transparent"></div>
                  <button onClick={() => setSelectedSpot(null)} className="absolute top-4 right-4 p-2 bg-black/20 rounded-full text-white hover:bg-black/40"><X size={20} /></button>
                  <div className="absolute bottom-6 left-6 text-white text-left pr-4">
                    <h2 className="text-2xl font-black leading-tight drop-shadow-lg">{selectedSpot.name}</h2>
                    <p className="text-xs font-bold opacity-90 truncate">{selectedSpot.address}</p>
                  </div>
               </div>
               <div className="flex-1 p-8 overflow-y-auto space-y-6 scrollbar-hide">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-widest mb-1 text-left">Facility Summary</h4>
                      {selectedSpot.distance !== undefined && (
                        <p className="text-xs font-bold text-indigo-600">{selectedSpot.distance.toFixed(2)} miles from search origin</p>
                      )}
                    </div>
                    <button 
                      onClick={() => handleRefreshSpot(selectedSpot)}
                      className={`p-3 bg-slate-50 rounded-2xl text-slate-400 hover:text-indigo-600 transition-all ${refreshingSpots.has(selectedSpot.id) ? 'animate-spin text-indigo-600' : ''}`}
                    >
                      <RefreshCcw size={18} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                      <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 text-left">
                        <p className="text-[10px] font-black text-slate-400 uppercase">Rate</p>
                        <p className="text-lg font-black text-slate-900">£{selectedSpot.pricePerHour}/hr</p>
                      </div>
                      <div className="p-4 bg-slate-50 rounded-3xl border border-slate-100 text-left">
                        <p className="text-[10px] font-black text-slate-400 uppercase">Status</p>
                        <p className={`text-xs font-black uppercase tracking-tighter ${selectedSpot.status === 'AVAILABLE' ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {selectedSpot.status}
                        </p>
                      </div>
                  </div>
                  {selectedSpot.chargerInfo && (
                    <div className="p-6 bg-indigo-50 rounded-[32px] border border-indigo-100 text-left">
                       <Zap className="text-indigo-600 mb-2" size={24} />
                       <h4 className="font-black text-indigo-900">{selectedSpot.chargerInfo.speed} Point</h4>
                       <p className="text-xs font-bold text-indigo-700/70 mb-4">{selectedSpot.chargerInfo.connectors.join(' • ')}</p>
                       <div className="flex justify-between items-center">
                          <span className="text-xl font-black text-indigo-600">£{selectedSpot.chargerInfo.pricePerKWh}/kWh</span>
                          <span className="text-[9px] font-black px-2 py-1 bg-white rounded-lg border border-indigo-200 text-indigo-600 uppercase">{selectedSpot.chargerInfo.isTethered ? 'Cable' : 'Socket'}</span>
                       </div>
                    </div>
                  )}

                  {/* Reviews Section */}
                  <div className="space-y-4 pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-widest text-left">User Reviews</h4>
                      <button 
                        onClick={() => setShowReviewForm(true)}
                        className="text-[9px] font-black uppercase tracking-widest text-indigo-600 px-3 py-1 bg-indigo-50 rounded-full hover:bg-indigo-100 transition-colors"
                      >
                        Add Review
                      </button>
                    </div>

                    <div className="space-y-4">
                      {selectedSpot.reviews && selectedSpot.reviews.length > 0 ? (
                        selectedSpot.reviews.map(review => (
                          <div key={review.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-100 text-left space-y-2">
                            <div className="flex justify-between items-start">
                              <span className="text-xs font-black text-slate-900">{review.author}</span>
                              <div className="flex gap-0.5">
                                {[...Array(5)].map((_, i) => (
                                  <Star key={i} size={10} className={i < review.rating ? "fill-yellow-400 text-yellow-400" : "text-slate-300"} />
                                ))}
                              </div>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed italic">"{review.comment}"</p>
                            <span className="block text-[8px] font-bold text-slate-400 uppercase">{review.date}</span>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-6 opacity-30">
                          <MessageCircle className="mx-auto mb-2" size={24} />
                          <p className="text-[10px] font-black uppercase">No reviews yet</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <button onClick={() => playTTS(`The spot at ${selectedSpot.name} is ${selectedSpot.status.toLowerCase()}. It is ${selectedSpot.distance?.toFixed(1) || '0'} miles away and costs ${selectedSpot.pricePerHour} pounds per hour.`)} className="w-full flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-indigo-600 border border-indigo-200 py-3 rounded-2xl hover:bg-indigo-50"><Volume2 size={14} /> Listen to Overview</button>
               </div>
               <div className="p-8 border-t border-slate-100 bg-slate-50">
                  <button onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${selectedSpot.lat},${selectedSpot.lng}`)} className="w-full bg-slate-900 text-white py-5 rounded-[24px] font-black text-lg flex items-center justify-center gap-3 shadow-xl active:scale-[0.98] transition-all"><Navigation size={22} /> Get Directions</button>
               </div>
            </div>
          </div>
        )}
      </div>

      {/* Review Form Modal */}
      {showReviewForm && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-md rounded-[40px] p-10 shadow-3xl animate-in zoom-in-95">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-2xl font-black">Add Your Review</h3>
              <button onClick={() => setShowReviewForm(false)} className="p-2 hover:bg-slate-100 rounded-full transition-all"><X size={24} /></button>
            </div>
            <div className="space-y-6">
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-2 text-left">Your Rating</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button 
                      key={star} 
                      onClick={() => setNewReviewRating(star)}
                      className="p-1 transition-transform hover:scale-110"
                    >
                      <Star 
                        size={32} 
                        className={star <= newReviewRating ? "fill-yellow-400 text-yellow-400" : "text-slate-200"} 
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-2 text-left">Comment</label>
                <textarea 
                  value={newReviewText}
                  onChange={(e) => setNewReviewText(e.target.value)}
                  placeholder="Tell others about your experience..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600 h-32 resize-none"
                />
              </div>
              <button 
                onClick={handleAddReview}
                disabled={!newReviewText.trim()}
                className="w-full bg-indigo-600 text-white py-4 rounded-2xl font-black shadow-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Post Review
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrefs && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-6">
           <div className="bg-white w-full max-w-md rounded-[40px] p-10 shadow-3xl overflow-y-auto max-h-[90vh]">
              <div className="flex justify-between items-center mb-8">
                 <h3 className="text-2xl font-black">Advanced Filters</h3>
                 <button onClick={() => setShowPrefs(false)} className="p-2 hover:bg-slate-100 rounded-full transition-all"><X size={24} /></button>
              </div>
              <div className="space-y-8">
                 <div>
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-4 text-left">Max Price/Hour: £{preferences.maxPricePerHour}</label>
                    <input type="range" min="0" max="50" step="1" value={preferences.maxPricePerHour} onChange={(e) => setPreferences({...preferences, maxPricePerHour: parseInt(e.target.value)})} className="w-full accent-indigo-600" />
                    <div className="flex justify-between mt-2 text-[10px] font-black text-slate-400">
                      <span>FREE</span>
                      <span>£50+</span>
                    </div>
                 </div>

                 <div>
                    <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block mb-4 text-left">Preferred Charger Speed</label>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.values(ChargerSpeed).map(speed => (
                        <button
                          key={speed}
                          onClick={() => setPreferences({...preferences, preferredChargerSpeed: speed})}
                          className={`px-3 py-3 rounded-2xl text-[10px] font-black border transition-all ${preferences.preferredChargerSpeed === speed ? 'bg-indigo-600 border-indigo-600 text-white shadow-md' : 'bg-slate-50 border-slate-100 text-slate-500 hover:border-indigo-200'}`}
                        >
                          {speed}
                        </button>
                      ))}
                    </div>
                 </div>

                 <div className="space-y-3">
                    <label className="flex items-center justify-between p-4 bg-slate-50 rounded-3xl cursor-pointer border border-transparent hover:border-indigo-100 transition-all">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 rounded-xl text-indigo-600"><CheckCircle2 size={18} /></div>
                        <span className="text-sm font-bold text-slate-700">Available Only</span>
                      </div>
                      <input type="checkbox" checked={preferences.onlyAvailable} onChange={() => setPreferences({...preferences, onlyAvailable: !preferences.onlyAvailable})} className="accent-indigo-600 w-5 h-5" />
                    </label>
                    <label className="flex items-center justify-between p-4 bg-slate-50 rounded-3xl cursor-pointer border border-transparent hover:border-indigo-100 transition-all">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 rounded-xl text-indigo-600"><Accessibility size={18} /></div>
                        <span className="text-sm font-bold text-slate-700">Accessible Only</span>
                      </div>
                      <input type="checkbox" checked={preferences.requireAccessible} onChange={() => setPreferences({...preferences, requireAccessible: !preferences.requireAccessible})} className="accent-indigo-600 w-5 h-5" />
                    </label>
                    <label className="flex items-center justify-between p-4 bg-slate-50 rounded-3xl cursor-pointer border border-transparent hover:border-indigo-100 transition-all">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-100 rounded-xl text-indigo-600"><Layers size={18} /></div>
                        <span className="text-sm font-bold text-slate-700">Covered Parking</span>
                      </div>
                      <input type="checkbox" checked={preferences.requireCovered} onChange={() => setPreferences({...preferences, requireCovered: !preferences.requireCovered})} className="accent-indigo-600 w-5 h-5" />
                    </label>
                 </div>
                 
                 <div className="flex gap-3">
                   <button onClick={() => setPreferences({
                     maxPricePerHour: 20,
                     preferredChargerSpeed: ChargerSpeed.ANY,
                     requireAccessible: false,
                     requireCovered: false,
                     onlyAvailable: false,
                   })} className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black hover:bg-slate-200 transition-all">Reset</button>
                   <button onClick={() => setShowPrefs(false)} className="flex-[2] bg-indigo-600 text-white py-4 rounded-2xl font-black shadow-lg hover:bg-indigo-700 transition-all">Apply Filters</button>
                 </div>
              </div>
           </div>
        </div>
      )}

      {showAI && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-md bg-slate-900/40">
           <div className="absolute inset-0" onClick={() => setShowAI(false)} />
           <div className="relative w-full max-w-4xl bg-white rounded-[48px] shadow-3xl flex h-[85vh] overflow-hidden animate-in zoom-in-95 duration-300">
              <div className="w-20 bg-slate-900 flex flex-col items-center py-8 gap-6 border-r border-slate-800">
                 {[
                   { id: 'CHAT', icon: <MessageSquare size={24} /> },
                   { id: 'VISION', icon: <Camera size={24} /> },
                   { id: 'GENERATE', icon: <ImageIcon size={24} /> },
                   { id: 'VIDEO', icon: <Video size={24} /> }
                 ].map(mode => (
                   <button 
                     key={mode.id} onClick={() => setAiMode(mode.id as any)} 
                     className={`p-4 rounded-2xl transition-all ${aiMode === mode.id ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-white'}`}
                   >
                     {mode.icon}
                   </button>
                 ))}
              </div>

              <div className="flex-1 flex flex-col bg-white">
                 <div className="p-8 border-b border-slate-100 flex items-center justify-between">
                    <div className="text-left">
                       <h3 className="text-2xl font-black text-slate-900">{aiMode} Hub</h3>
                       <p className="text-[10px] font-black text-indigo-600 uppercase tracking-widest">Advanced UK Logistics AI</p>
                    </div>
                    <button onClick={() => setShowAI(false)} className="p-3 bg-slate-100 rounded-full hover:bg-slate-200"><X size={20} /></button>
                 </div>

                 <div className="flex-1 overflow-y-auto p-10 space-y-8 no-scrollbar scroll-smooth">
                    {aiHistory.length === 0 && (
                      <div className="h-full flex flex-col items-center justify-center opacity-30 text-center space-y-4">
                         <div className="p-8 bg-slate-100 rounded-[48px]"><Wand2 size={48} className="text-indigo-600" /></div>
                         <p className="font-black text-xl">Command the future of logistics</p>
                      </div>
                    )}
                    {aiHistory.map((msg, i) => (
                      <div key={i} className={`flex gap-6 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                         <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 mt-1 shadow-sm ${msg.role === 'user' ? 'bg-slate-900 text-white' : 'bg-indigo-600 text-white'}`}>
                            {msg.role === 'user' ? <Compass size={24} /> : <Zap size={24} />}
                         </div>
                         <div className={`p-8 rounded-[32px] text-sm leading-relaxed max-w-[75%] text-left shadow-sm border ${msg.role === 'user' ? 'bg-slate-900 text-white border-slate-800 rounded-tr-none' : 'bg-white border-slate-100 text-slate-800 rounded-tl-none'}`}>
                            {msg.text}
                            {msg.media?.map((m, mi) => (
                               <div key={mi} className="mt-4 rounded-3xl overflow-hidden border border-slate-200 shadow-md">
                                  {m.type === 'image' ? <img src={m.url} className="w-full h-auto" /> : <video src={m.url} controls className="w-full h-auto" />}
                               </div>
                            ))}
                         </div>
                      </div>
                    ))}
                    {aiLoading && (
                      <div className="flex items-center gap-3 text-indigo-600 font-black px-6 py-3 bg-indigo-50 rounded-full w-fit animate-pulse">
                        <RefreshCcw className="animate-spin" size={18} /> Gemini is processing...
                      </div>
                    )}
                 </div>

                 <div className="p-10 bg-slate-50 border-t border-slate-100">
                    <div className="flex flex-col gap-4">
                       {(['VISION', 'VIDEO'].includes(aiMode)) && (
                         <div className="flex gap-4 items-center">
                            <label className="flex-1 cursor-pointer bg-white p-4 rounded-3xl border-2 border-dashed border-slate-300 hover:border-indigo-400 transition-all flex items-center justify-center gap-3">
                               <ImageIcon size={20} className="text-slate-400" />
                               <span className="text-sm font-black text-slate-500 uppercase tracking-widest">{uploadedMedia ? 'Asset Ready' : 'Upload Asset'}</span>
                               <input type="file" className="hidden" onChange={handleFileUpload} accept="image/*,video/*" />
                            </label>
                            {uploadedMedia && <button onClick={() => setUploadedMedia(null)} className="p-4 bg-rose-100 text-rose-600 rounded-2xl hover:bg-rose-200"><RefreshCcw size={20} /></button>}
                         </div>
                       )}
                       <div className="flex gap-4 bg-white p-3 rounded-[36px] border border-slate-200 shadow-xl">
                          <input 
                            type="text" placeholder={`Type a ${aiMode.toLowerCase()} command...`}
                            className="flex-1 bg-transparent border-none px-6 py-4 font-black text-slate-700 focus:ring-0"
                            onKeyDown={(e) => { if (e.key === 'Enter') { runMultimodalCommand((e.target as any).value); (e.target as any).value = ''; }}}
                          />
                          <button onClick={() => { const i = document.querySelector('input[placeholder*="command"]') as any; runMultimodalCommand(i.value); i.value = ''; }} className="p-5 bg-indigo-600 text-white rounded-[28px] shadow-2xl hover:bg-indigo-700 transition-all active:scale-90"><ChevronRight size={28} /></button>
                       </div>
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
