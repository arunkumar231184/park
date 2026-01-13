
import { GoogleGenAI, Type, Modality, LiveServerMessage } from "@google/genai";
import { UserPreferences, ChargerSpeed, SpotStatus, SpotType, LocationSpot } from "../types";

const getAI = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

// Manual Base64 Implementation as per guidelines
function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export const getProAdvice = async (query: string, history: any[]) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: [
        ...history.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
        { role: 'user', parts: [{ text: query }] }
      ],
      config: {
        thinkingConfig: { thinkingBudget: 32768 },
        systemInstruction: "You are an elite UK transport consultant. Use your advanced reasoning to solve complex multi-stop route planning, focusing on maximizing efficiency and identifying spots with both parking and EV charging (Hybrid spots).",
      }
    });
    return { text: response.text || "No response generated." };
  } catch (e) {
    return { text: "Error in reasoning module." };
  }
};

export const optimizeRouteOrder = async (spots: LocationSpot[], startPos: { lat: number, lng: number }) => {
  const ai = getAI();
  try {
    const spotList = spots.map((s, idx) => `ID ${idx}: ${s.name} (${s.lat}, ${s.lng})`).join('\n');
    const prompt = `Given the starting position (${startPos.lat}, ${startPos.lng}) and the following list of locations:\n${spotList}\n\nProvide the optimal visiting sequence to minimize travel distance. Return ONLY an array of the indices in the visiting order, like [2, 0, 1].`;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER }
        }
      }
    });
    return JSON.parse(response.text?.trim() || '[]');
  } catch (e) {
    console.error("Route optimization failed", e);
    return null;
  }
};

export const analyzeMedia = async (prompt: string, base64Data: string, mimeType: string) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: {
        parts: [
          { inlineData: { data: base64Data, mimeType } },
          { text: prompt }
        ]
      }
    });
    return response.text;
  } catch (e) {
    return "Failed to analyze media.";
  }
};

export const generateImage = async (prompt: string, aspectRatio: string = "1:1") => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: { parts: [{ text: prompt }] },
      config: {
        imageConfig: { aspectRatio: aspectRatio as any, imageSize: "1K" }
      }
    });
    const part = response.candidates?.[0]?.content?.parts.find(p => p.inlineData);
    return part?.inlineData?.data ? `data:image/png;base64,${part.inlineData.data}` : null;
  } catch (e) {
    return null;
  }
};

export const generateVideo = async (prompt: string, imageBase64?: string, isPortrait: boolean = false) => {
  const ai = getAI();
  try {
    let operation = await ai.models.generateVideos({
      model: 'veo-3.1-fast-generate-preview',
      prompt: prompt,
      ...(imageBase64 ? { image: { imageBytes: imageBase64, mimeType: 'image/png' } } : {}),
      config: {
        numberOfVideos: 1,
        resolution: '720p',
        aspectRatio: isPortrait ? '9:16' : '16:9'
      }
    });

    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      operation = await ai.operations.getVideosOperation({ operation: operation });
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    const response = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  } catch (e) {
    return null;
  }
};

export const textToSpeech = async (text: string) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Say warmly: ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } }
        }
      }
    });
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) return null;

    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    const buffer = await decodeAudioData(decode(base64Audio), ctx, 24000, 1);
    return buffer;
  } catch (e) {
    return null;
  }
};

interface LiveCallbacks {
  onTranscript: (text: string, isUser: boolean) => void;
  onSearchRequest: (query: string) => void;
  onAddTripRequest: (spotName: string) => void;
  onOptimizeRequest: () => void;
  onStopRequest: () => void;
  onError: (error: string) => void;
}

export const connectLive = (callbacks: LiveCallbacks) => {
  const ai = getAI();
  const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  let nextStartTime = 0;
  const sources = new Set<AudioBufferSourceNode>();

  const searchLocationFn = {
    name: 'search_location',
    parameters: {
      type: Type.OBJECT,
      description: 'Find parking, EV charging, or combined Hybrid spots in a UK area or city.',
      properties: {
        query: { type: Type.STRING, description: 'Area name or postcode. Mention if you specifically want Hybrid spots.' }
      },
      required: ['query']
    }
  };

  const addToTripFn = {
    name: 'add_to_trip',
    parameters: {
      type: Type.OBJECT,
      description: 'Add a specific parking or charging spot to the current trip plan.',
      properties: {
        spot_name: { type: Type.STRING, description: 'The name of the spot to add.' }
      },
      required: ['spot_name']
    }
  };

  const optimizeTripFn = {
    name: 'optimize_trip',
    parameters: {
      type: Type.OBJECT,
      description: 'Run the smart route optimizer for the current trip plan.',
      properties: {}
    }
  };

  const stopVoiceModeFn = {
    name: 'stop_voice_mode',
    parameters: {
      type: Type.OBJECT,
      description: 'Stop the voice assistant session.',
      properties: {}
    }
  };

  const sessionPromise = ai.live.connect({
    model: 'gemini-2.5-flash-native-audio-preview-12-2025',
    callbacks: {
      onopen: () => console.log('Live session opened'),
      onmessage: async (message: LiveServerMessage) => {
        if (message.toolCall) {
          for (const fc of message.toolCall.functionCalls) {
            let result = "Action executed.";
            if (fc.name === 'search_location') {
              callbacks.onSearchRequest((fc.args as any).query);
              result = `Searching for ${(fc.args as any).query}...`;
            } else if (fc.name === 'add_to_trip') {
              callbacks.onAddTripRequest((fc.args as any).spot_name);
              result = `Adding ${(fc.args as any).spot_name} to trip.`;
            } else if (fc.name === 'optimize_trip') {
              callbacks.onOptimizeRequest();
              result = "Optimizing your route sequence.";
            } else if (fc.name === 'stop_voice_mode') {
              callbacks.onStopRequest();
              result = "Voice mode deactivated.";
            }
            
            sessionPromise.then(session => {
              session.sendToolResponse({
                functionResponses: {
                  id: fc.id,
                  name: fc.name,
                  response: { result },
                }
              });
            });
          }
        }

        const parts = message.serverContent?.modelTurn?.parts || [];
        for (const part of parts) {
          if (part.inlineData?.data) {
            nextStartTime = Math.max(nextStartTime, outputAudioContext.currentTime);
            const buffer = await decodeAudioData(decode(part.inlineData.data), outputAudioContext, 24000, 1);
            const source = outputAudioContext.createBufferSource();
            source.buffer = buffer;
            source.connect(outputAudioContext.destination);
            source.start(nextStartTime);
            nextStartTime += buffer.duration;
            sources.add(source);
          }
        }

        if (message.serverContent?.outputTranscription) {
          callbacks.onTranscript(message.serverContent.outputTranscription.text, false);
        } else if (message.serverContent?.inputTranscription) {
          callbacks.onTranscript(message.serverContent.inputTranscription.text, true);
        }

        if (message.serverContent?.interrupted) {
          sources.forEach(s => { try { s.stop(); } catch(e) {} });
          sources.clear();
          nextStartTime = 0;
        }
      },
      onerror: (e) => {
        console.error('Live Error:', e);
        callbacks.onError("Network error: Check your API key and connection.");
      },
      onclose: () => console.log('Live session closed'),
    },
    config: {
      responseModalities: [Modality.AUDIO],
      outputAudioTranscription: {},
      inputAudioTranscription: {},
      tools: [{ functionDeclarations: [searchLocationFn, addToTripFn, optimizeTripFn, stopVoiceModeFn] }],
      systemInstruction: "You are the voice assistant for 'UK Park & Charge'. Your primary role is to trigger tools based on user speech. Use 'search_location' for queries about finding spots (Parking, EV, or Hybrid). Use 'add_to_trip' if the user wants to add a specific spot by name. Use 'optimize_trip' if the user asks to plan, optimize, or reorder their route. Use 'stop_voice_mode' if the user says 'stop', 'quit', or 'bye'. Hybrid spots offer BOTH parking and charging and are highly recommended. Keep your audio responses brief and professional."
    }
  });

  return {
    sendAudio: async (float32Array: Float32Array) => {
      try {
        const session = await sessionPromise;
        const int16 = new Int16Array(float32Array.length);
        for (let i = 0; i < float32Array.length; i++) {
          const s = Math.max(-1, Math.min(1, float32Array[i]));
          int16[i] = s < 0 ? s * 32768 : s * 32767;
        }
        session.sendRealtimeInput({
          media: { 
            data: encode(new Uint8Array(int16.buffer)), 
            mimeType: 'audio/pcm;rate=16000' 
          }
        });
      } catch (e) {}
    },
    close: async () => {
      try {
        const session = await sessionPromise;
        session.close();
      } catch (e) {}
    }
  };
};

export const parseLocationRequest = async (query: string) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-flash-lite-latest",
      contents: `Extract coordinates for: "${query}".`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            locationName: { type: Type.STRING },
            latitude: { type: Type.NUMBER },
            longitude: { type: Type.NUMBER }
          },
          required: ['locationName', 'latitude', 'longitude']
        }
      }
    });
    const parsed = JSON.parse(response.text?.trim() || '{}');
    // Sanitize to ensure we return numbers
    if (parsed.latitude && isNaN(Number(parsed.latitude))) parsed.latitude = undefined;
    if (parsed.longitude && isNaN(Number(parsed.longitude))) parsed.longitude = undefined;
    return parsed;
  } catch (e) { return null; }
};

export const findSpotsAtLocation = async (query: string, lat: number, lng: number, preferences?: UserPreferences) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Search for parking/charging near ${query}. Focus especially on Hybrid spots which offer both services. Also identify if each location is within a ULEZ (Ultra Low Emission Zone).`,
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              name: { type: Type.STRING },
              type: { type: Type.STRING, enum: ['PARKING', 'EV_CHARGER', 'HYBRID'] },
              status: { type: Type.STRING, enum: ['AVAILABLE', 'BUSY', 'FULL', 'OUT_OF_ORDER', 'MAINTENANCE', 'UNKNOWN'] },
              lat: { type: Type.NUMBER },
              lng: { type: Type.NUMBER },
              pricePerHour: { type: Type.NUMBER },
              availability: { type: Type.NUMBER },
              address: { type: Type.STRING },
              description: { type: Type.STRING },
              lastUpdated: { type: Type.STRING },
              reliabilityScore: { type: Type.NUMBER },
              isInUlez: { type: Type.BOOLEAN, description: 'True if the location is within the London Ultra Low Emission Zone.' },
              reviews: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { author: { type: Type.STRING }, rating: { type: Type.NUMBER }, comment: { type: Type.STRING }, date: { type: Type.STRING } } } }
            },
            required: ['id', 'name', 'type', 'status', 'lat', 'lng', 'address', 'pricePerHour', 'availability', 'lastUpdated', 'reliabilityScore']
          }
        }
      }
    });
    const parsed = JSON.parse(response.text?.trim() || '[]');
    // Filter out items with invalid coordinates to prevent Leaflet crash
    return parsed
      .filter((item: any) => 
        item.lat !== null && item.lat !== undefined && !isNaN(Number(item.lat)) &&
        item.lng !== null && item.lng !== undefined && !isNaN(Number(item.lng))
      )
      .map((item: any) => ({
        ...item,
        lat: Number(item.lat),
        lng: Number(item.lng),
        type: item.type.toUpperCase() as SpotType
      }));
  } catch (e) { return null; }
};

export const refreshSpotStatus = async (spot: LocationSpot) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Refresh status for ${spot.name}.`,
      config: {
        tools: [{ googleSearch: {} }],
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING, enum: ['AVAILABLE', 'BUSY', 'FULL', 'OUT_OF_ORDER'] },
            pricePerHour: { type: Type.NUMBER }
          },
          required: ['status', 'pricePerHour']
        }
      }
    });
    return JSON.parse(response.text?.trim() || '{}');
  } catch (e) { return null; }
};
