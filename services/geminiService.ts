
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
        systemInstruction: "You are an elite UK transport consultant. Use your advanced reasoning to solve complex multi-stop route planning.",
      }
    });
    return { text: response.text || "No response generated." };
  } catch (e) {
    return { text: "Error in reasoning module." };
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

export const connectLive = (
  onTranscript: (text: string, isUser: boolean) => void, 
  onSearchRequest: (query: string) => void,
  onError: (error: string) => void
) => {
  const ai = getAI();
  const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
  let nextStartTime = 0;
  const sources = new Set<AudioBufferSourceNode>();

  const searchLocationFn = {
    name: 'search_location',
    parameters: {
      type: Type.OBJECT,
      description: 'Search for parking or EV charging spots in a specific UK location or area.',
      properties: {
        query: {
          type: Type.STRING,
          description: 'The location name, postcode, or area to search in (e.g., "Soho", "Manchester Piccadilly").',
        },
      },
      required: ['query'],
    },
  };

  const sessionPromise = ai.live.connect({
    model: 'gemini-2.5-flash-native-audio-preview-12-2025',
    callbacks: {
      onopen: () => console.log('Live session opened'),
      onmessage: async (message: LiveServerMessage) => {
        // Handle Tool Calls
        if (message.toolCall) {
          for (const fc of message.toolCall.functionCalls) {
            if (fc.name === 'search_location') {
              const query = (fc.args as any).query;
              onSearchRequest(query);
              
              // Respond to the model to confirm action
              sessionPromise.then(session => {
                session.sendToolResponse({
                  functionResponses: [{
                    id: fc.id,
                    name: fc.name,
                    response: { result: `Searching for spots near ${query}...` },
                  }]
                });
              });
            }
          }
        }

        // Handle Audio Output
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

        // Handle Transcriptions
        if (message.serverContent?.outputTranscription) {
          onTranscript(message.serverContent.outputTranscription.text, false);
        } else if (message.serverContent?.inputTranscription) {
          onTranscript(message.serverContent.inputTranscription.text, true);
        }

        if (message.serverContent?.interrupted) {
          sources.forEach(s => { try { s.stop(); } catch(e) {} });
          sources.clear();
          nextStartTime = 0;
        }
      },
      onerror: (e) => {
        console.error('Live Error:', e);
        onError("Network error: Failed to connect to Gemini Live. Check your API key and connection.");
      },
      onclose: () => console.log('Live session closed'),
    },
    config: {
      responseModalities: [Modality.AUDIO],
      outputAudioTranscription: {},
      inputAudioTranscription: {},
      tools: [{ functionDeclarations: [searchLocationFn] }],
      systemInstruction: "You are a voice-driven UK parking assistant. When the user asks to find parking or charging, call search_location. Keep responses brief."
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
      } catch (e) {
        console.error("Failed to send audio:", e);
      }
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
      contents: `Extract coordinates for: "${query}". Return JSON with locationName, latitude, longitude, postcode.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            locationName: { type: Type.STRING },
            latitude: { type: Type.NUMBER },
            longitude: { type: Type.NUMBER },
            postcode: { type: Type.STRING }
          },
          required: ['locationName', 'latitude', 'longitude']
        }
      }
    });
    return JSON.parse(response.text?.trim() || '{}');
  } catch (e) { return null; }
};

export const findSpotsAtLocation = async (query: string, lat: number, lng: number, preferences?: UserPreferences) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Search for 5 high-quality real parking or EV charging spots near ${query} (Lat: ${lat}, Lng: ${lng}). 
      Ensure 'type' is strictly one of 'PARKING', 'EV_CHARGER', or 'HYBRID'. 
      Prioritize accuracy for price and availability.`,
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
              restrictions: {
                type: Type.OBJECT,
                properties: {
                  heightLimit: { type: Type.NUMBER },
                  isUlez: { type: Type.BOOLEAN },
                  isCongestionZone: { type: Type.BOOLEAN },
                  isAccessible: { type: Type.BOOLEAN },
                  isCovered: { type: Type.BOOLEAN }
                }
              },
              chargerInfo: {
                type: Type.OBJECT,
                properties: {
                  speed: { type: Type.STRING },
                  connectors: { type: Type.ARRAY, items: { type: Type.STRING } },
                  pricePerKWh: { type: Type.NUMBER },
                  reliabilityScore: { type: Type.NUMBER },
                  isTethered: { type: Type.BOOLEAN },
                  provider: { type: Type.STRING }
                }
              }
            },
            required: ['id', 'name', 'type', 'status', 'lat', 'lng', 'address', 'pricePerHour', 'availability', 'lastUpdated', 'reliabilityScore']
          }
        }
      }
    });
    const parsed = JSON.parse(response.text?.trim() || '[]');
    return parsed.map((item: any) => ({
      ...item,
      type: item.type.toUpperCase() as SpotType
    }));
  } catch (e) { return null; }
};

export const refreshSpotStatus = async (spot: LocationSpot) => {
  const ai = getAI();
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Refresh the current real-time status and price for ${spot.name} at ${spot.address}. 
      Return only JSON with 'status' (AVAILABLE, BUSY, FULL, OUT_OF_ORDER) and 'pricePerHour'.`,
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
