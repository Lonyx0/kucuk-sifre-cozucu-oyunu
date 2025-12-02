import React, { useEffect, useRef, useState, useCallback } from 'react';
import { getAiInstance } from '../services/gemini';
import { createPcmBlob, decodeAudioData, base64ToUint8Array } from '../services/audioUtils';
import { Modality, LiveServerMessage } from '@google/genai';
import { Mic, MicOff, Volume2, Loader2 } from 'lucide-react';

export const LiveHelper: React.FC = () => {
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  
  // Audio Refs
  const inputContextRef = useRef<AudioContext | null>(null);
  const outputContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<any>(null); // Keep session promise/obj
  const nextStartTimeRef = useRef<number>(0);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);

  const startSession = async () => {
    try {
      setStatus('connecting');
      const ai = getAiInstance();
      
      // Initialize Audio Contexts
      inputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      outputContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: "Sen okul öncesi bir çocuk için mantık bulmacası oyununda neşeli ve teşvik edici bir oyun sunucusu yardımcısısın. Cümleleri kısa, basit ve teşvik edici tut. Bulmacayı çözme, sadece ipuçları ver. Türkçe konuş. Bağlantı kurulduğunda 'Hoş geldin küçük ajan' diyerek başla ve oyunun amacının gizli sayıları bulmak olduğunu bir cümleyle anlat.",
          speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } }
          }
        },
        callbacks: {
          onopen: () => {
            console.log("Live Session Opened");
            setStatus('connected');
            
            // Setup Input Streaming
            if (!inputContextRef.current) return;
            const ctx = inputContextRef.current;
            sourceRef.current = ctx.createMediaStreamSource(stream);
            processorRef.current = ctx.createScriptProcessor(4096, 1, 1);
            
            processorRef.current.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createPcmBlob(inputData);
              sessionPromise.then(session => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };

            sourceRef.current.connect(processorRef.current);
            processorRef.current.connect(ctx.destination);
          },
          onmessage: async (msg: LiveServerMessage) => {
            const data = msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (data && outputContextRef.current) {
              const ctx = outputContextRef.current;
              const buffer = await decodeAudioData(base64ToUint8Array(data), ctx, 24000, 1);
              
              const source = ctx.createBufferSource();
              source.buffer = buffer;
              source.connect(ctx.destination);
              
              const now = ctx.currentTime;
              // Ensure we schedule after the previous chunk or now, whichever is later
              const startTime = Math.max(now, nextStartTimeRef.current);
              source.start(startTime);
              nextStartTimeRef.current = startTime + buffer.duration;
            }
          },
          onclose: () => {
            setStatus('disconnected');
            setActive(false);
          },
          onerror: (err) => {
            console.error("Live API Error", err);
            setStatus('disconnected');
            setActive(false);
          }
        }
      });
      
      sessionRef.current = sessionPromise;
      setActive(true);

    } catch (e) {
      console.error(e);
      setStatus('disconnected');
    }
  };

  const stopSession = () => {
    if (sessionRef.current) {
        sessionRef.current.then((s: any) => s.close());
    }
    if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
    }
    if (inputContextRef.current) inputContextRef.current.close();
    if (outputContextRef.current) outputContextRef.current.close();
    
    // Cleanup nodes
    processorRef.current?.disconnect();
    sourceRef.current?.disconnect();

    setStatus('disconnected');
    setActive(false);
    nextStartTimeRef.current = 0;
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      <button
        onClick={active ? stopSession : startSession}
        className={`flex items-center gap-2 px-6 py-4 rounded-full shadow-xl transition-all transform hover:scale-105 ${
          active 
            ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse' 
            : 'bg-gradient-to-r from-blue-500 to-indigo-600 text-white'
        }`}
      >
        {status === 'connecting' ? (
           <Loader2 className="w-6 h-6 animate-spin" />
        ) : active ? (
           <Mic className="w-6 h-6" />
        ) : (
           <Volume2 className="w-6 h-6" />
        )}
        <span className="font-bold text-lg">
            {active ? "Sohbeti Durdur" : "Yardımcıyla Konuş"}
        </span>
      </button>
    </div>
  );
};