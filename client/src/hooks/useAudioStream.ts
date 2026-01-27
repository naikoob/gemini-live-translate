import { useState, useRef, useEffect, useCallback } from 'react';
import { floatTo16BitPCM, arrayBufferToBase64, base64ToArrayBuffer } from '../lib/audioUtils';

export interface TranscriptItem {
    role: 'user' | 'model';
    text: string;
    isStreaming?: boolean;
}

export const useAudioStream = () => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [isConnected, setIsConnected] = useState(false);
    const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
    
    // Audio Contexts
    const audioContextRef = useRef<AudioContext | null>(null);
    const audioWorkletNodeRef = useRef<AudioWorkletNode | null>(null);
    const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
    
    // Playback
    const nextPlayTimeRef = useRef<number>(0);

    // Latency Tracking
    const lastSpeechTimestampRef = useRef<number>(0);
    const isWaitingForResponseRef = useRef<boolean>(false);
    const hasRecordedTTFTRef = useRef<boolean>(false);
    const hasRecordedTTFARef = useRef<boolean>(false);

    // WebSocket
    const wsRef = useRef<WebSocket | null>(null);

    const connect = useCallback(() => {
        if (wsRef.current?.readyState === WebSocket.OPEN) return;
        
        // Dynamic WebSocket URL
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const host = window.location.hostname === 'localhost' ? 'localhost:3000' : window.location.host;
        const wsUrl = `${protocol}//${host}`;
        
        console.log(`Connecting to WebSocket at: ${wsUrl}`);
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
            console.log('Connected to server');
            setIsConnected(true);
        };

        ws.onmessage = async (event) => {
            try {
                const data = JSON.parse(event.data);
                
                // 1. Handle User Speech Transcription
                if (data.serverContent?.inputTranscription) {
                    const { text, finished } = data.serverContent.inputTranscription;
                    if (text) {
                        setTranscript(prev => {
                            const newTranscript = [...prev];
                            const lastItem = newTranscript[newTranscript.length - 1];
                            
                            if (lastItem && lastItem.role === 'user' && lastItem.isStreaming) {
                                // If the new text doesn't start with the old text, it might be a delta
                                // Otherwise, it's a cumulative update and we replace it.
                                if (text.length > lastItem.text.length && text.startsWith(lastItem.text)) {
                                    lastItem.text = text;
                                } else if (!lastItem.text.endsWith(text)) {
                                    lastItem.text += (lastItem.text ? " " : "") + text;
                                }
                                lastItem.isStreaming = !finished;
                            } else {
                                newTranscript.push({ role: 'user', text, isStreaming: !finished });
                            }
                            return newTranscript;
                        });
                    }
                }

                // 2. Handle Gemini Response Transcription (Streaming)
                if (data.serverContent?.outputTranscription) {
                    const { text, finished } = data.serverContent.outputTranscription;
                    if (text) {
                        // Record TTFT (Time to First Text)
                        if (isWaitingForResponseRef.current && !hasRecordedTTFTRef.current) {
                            const ttft = Date.now() - lastSpeechTimestampRef.current;
                            console.log(`[Latency] TTFT (Text): ${ttft}ms`);
                            hasRecordedTTFTRef.current = true;
                        }

                        setTranscript(prev => {
                            const newTranscript = [...prev];
                            const lastItem = newTranscript[newTranscript.length - 1];
                            
                            if (lastItem && lastItem.role === 'model' && lastItem.isStreaming) {
                                if (text.length > lastItem.text.length && text.startsWith(lastItem.text)) {
                                    lastItem.text = text;
                                } else if (!lastItem.text.endsWith(text)) {
                                    lastItem.text += (lastItem.text ? " " : "") + text;
                                }
                                lastItem.isStreaming = !finished;
                            } else {
                                newTranscript.push({ role: 'model', text, isStreaming: !finished });
                            }
                            return newTranscript;
                        });
                    }
                }

                // 3. Handle Audio and Final Text
                if (data.serverContent?.modelTurn?.parts) {
                    for (const part of data.serverContent.modelTurn.parts) {
                        if (part.inlineData && part.inlineData.mimeType.startsWith('audio/pcm')) {
                            // Record TTFA (Time to First Audio)
                            if (isWaitingForResponseRef.current && !hasRecordedTTFARef.current) {
                                const ttfa = Date.now() - lastSpeechTimestampRef.current;
                                console.log(`[Latency] TTFA (Audio): ${ttfa}ms`);
                                hasRecordedTTFARef.current = true;
                            }

                            const audioData = base64ToArrayBuffer(part.inlineData.data);
                            playAudioChunk(audioData);
                        }
                    }
                }

                // 4. Handle Turn Completion or Interruption
                if (data.serverContent?.interrupted || data.serverContent?.turnComplete) {
                    isWaitingForResponseRef.current = false;
                    hasRecordedTTFTRef.current = false;
                    hasRecordedTTFARef.current = false;

                    if (data.serverContent?.interrupted) {
                        setTranscript(prev => {
                            const newTranscript = [...prev];
                            const lastItem = newTranscript[newTranscript.length - 1];
                            if (lastItem && lastItem.role === 'model') {
                                lastItem.isStreaming = false;
                            }
                            return newTranscript;
                        });
                    }

                    if (data.serverContent?.turnComplete) {
                        setTranscript(prev => {
                            const newTranscript = [...prev];
                            const lastItem = newTranscript[newTranscript.length - 1];
                            if (lastItem && lastItem.role === 'model') {
                                lastItem.isStreaming = false;
                            }
                            return newTranscript;
                        });
                    }
                }
            } catch (error) {
                console.error('Error processing message:', error);
            }
        };

        ws.onclose = () => {
            console.log('Disconnected from server');
            setIsConnected(false);
            setTranscript([]);
            stopAudio();
        };
    }, []);

    const disconnect = useCallback(() => {
        if (wsRef.current) {
            wsRef.current.close();
            wsRef.current = null;
        }
        stopAudio();
    }, []);

    const playAudioChunk = (audioData: ArrayBuffer) => {
        if (!audioContextRef.current) return;

        const float32Data = new Float32Array(audioData.byteLength / 2);
        const dataView = new DataView(audioData);
        
        for (let i = 0; i < audioData.byteLength / 2; i++) {
            const int16 = dataView.getInt16(i * 2, true); // Little endian
            float32Data[i] = int16 / 32768.0;
        }

        const buffer = audioContextRef.current.createBuffer(1, float32Data.length, 24000); // Gemini output is usually 24kHz
        buffer.copyToChannel(float32Data, 0);

        const source = audioContextRef.current.createBufferSource();
        source.buffer = buffer;
        source.connect(audioContextRef.current.destination);

        // Schedule playback
        const currentTime = audioContextRef.current.currentTime;
        if (nextPlayTimeRef.current < currentTime) {
            nextPlayTimeRef.current = currentTime;
        }
        
        source.start(nextPlayTimeRef.current);
        nextPlayTimeRef.current += buffer.duration;
    };

    const startAudio = async () => {
        if (!navigator.mediaDevices || !wsRef.current) return;

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            
            // Initialize AudioContext if not already done
            if (!audioContextRef.current) {
                audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({
                    sampleRate: 16000, // We want 16kHz for input
                });
                await audioContextRef.current.audioWorklet.addModule('/audio-processor.js');
            } else if (audioContextRef.current.state === 'suspended') {
                await audioContextRef.current.resume();
            }

            const ctx = audioContextRef.current;
            const source = ctx.createMediaStreamSource(stream);
            const worklet = new AudioWorkletNode(ctx, 'pcm-processor');

            let audioBuffer: Float32Array[] = [];
            let currentBufferSize = 0;
            const BATCH_SIZE = 800; // ~50ms at 16kHz

            worklet.port.onmessage = (event) => {
                if (event.data.type === 'speech_start') {
                    isWaitingForResponseRef.current = false;
                    hasRecordedTTFTRef.current = false;
                    hasRecordedTTFARef.current = false;
                    return;
                }

                if (event.data.type === 'speech_stop') {
                    lastSpeechTimestampRef.current = event.data.timestamp;
                    isWaitingForResponseRef.current = true;
                    return;
                }

                if (event.data.type !== 'audio_data') return;

                const inputData = event.data.data;
                audioBuffer.push(new Float32Array(inputData));
                currentBufferSize += inputData.length;

                if (currentBufferSize >= BATCH_SIZE) {
                    const combinedBuffer = new Float32Array(currentBufferSize);
                    let offset = 0;
                    for (const chunk of audioBuffer) {
                        combinedBuffer.set(chunk, offset);
                        offset += chunk.length;
                    }

                    const pcm16 = floatTo16BitPCM(combinedBuffer);
                    const base64 = arrayBufferToBase64(pcm16.buffer);

                    // Send to Server
                    if (wsRef.current?.readyState === WebSocket.OPEN) {
                        wsRef.current.send(JSON.stringify({
                            realtimeInput: {
                                mediaChunks: [{
                                    mimeType: "audio/pcm",
                                    data: base64
                                }]
                            }
                        }));
                    }

                    audioBuffer = [];
                    currentBufferSize = 0;
                }
            };

            source.connect(worklet);
            // Connect to a mute node to keep the graph alive but silence output
            // (prevent feedback loop)
            // Note: Modern browsers might not need this if the worklet is kept alive by reference,
            // but it's safer.
            // However, we strictly don't want the mic input going to speakers.
            // worklet.connect(ctx.destination); <-- Don't do this directly.

            sourceNodeRef.current = source;
            audioWorkletNodeRef.current = worklet;
            
            setIsPlaying(true);
        } catch (error) {
            console.error('Error starting audio:', error);
        }
    };

    const stopAudio = () => {
        setIsPlaying(false);
        if (sourceNodeRef.current) sourceNodeRef.current.disconnect();
        if (audioWorkletNodeRef.current) audioWorkletNodeRef.current.disconnect();
        if (audioContextRef.current) audioContextRef.current.close();
        audioContextRef.current = null;
    };

    useEffect(() => {
        // Cleanup on unmount
        return () => {
            disconnect();
        };
    }, [disconnect]);

    return { isConnected, isPlaying, transcript, connect, disconnect, startAudio, stopAudio };
};
