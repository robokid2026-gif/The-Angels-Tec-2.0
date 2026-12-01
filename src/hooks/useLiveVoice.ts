import { useCallback, useEffect, useRef, useState } from "react";
import type { CompanionMode, VoiceStatus } from "../types";
import { selectSpeechVoiceConfig } from "../utils/voiceSelection";

interface UseLiveVoiceOptions {
  companionMode?: CompanionMode;
  onUserTranscript?: (text: string) => void;
  onAssistantTranscript?: (text: string) => void;
  onSpeakingChange?: (speaking: boolean) => void;
}

function createSafeAudioContext(preferredSampleRate: number): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("Web Audio API is not supported in this browser.");
  }
  try {
    return new AudioCtx({ sampleRate: preferredSampleRate });
  } catch {
    return new AudioCtx();
  }
}

function resampleLinear(
  buffer: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array<ArrayBuffer> {
  if (fromRate === toRate) {
    const copy = new Float32Array(new ArrayBuffer(buffer.length * 4));
    copy.set(buffer);
    return copy;
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(new ArrayBuffer(outLength * 4));
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = buffer[idx] ?? 0;
    const s1 = buffer[Math.min(buffer.length - 1, idx + 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (inputRate === targetRate) return buffer;
  const ratio = inputRate / targetRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (
      let i = offsetBuffer;
      i < nextOffsetBuffer && i < buffer.length;
      i++
    ) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function encodeWavFromFloat32Chunks(
  chunks: Float32Array[],
  sampleRate = 16000
): string {
  const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
  const dataByteLength = totalSamples * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(wavBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  const bytes = new Uint8Array(wavBuffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const outBuffer = new ArrayBuffer(sampleCount * 4);
  const float32 = new Float32Array(outBuffer);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function useLiveVoice({
  companionMode = "angels",
  onUserTranscript,
  onAssistantTranscript,
  onSpeakingChange,
}: UseLiveVoiceOptions) {
  const [status, setStatus] = useState<VoiceStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveInputPreview, setLiveInputPreview] = useState("");
  const [liveOutputPreview, setLiveOutputPreview] = useState("");

  const statusRef = useRef<VoiceStatus>("disconnected");
  statusRef.current = status;
  const companionModeRef = useRef<CompanionMode>(companionMode);
  companionModeRef.current = companionMode;

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const isSpeakingRef = useRef(false);
  const isSessionReadyRef = useRef(false);
  const hasErrorRef = useRef(false);
  const queuedFramesRef = useRef<string[]>([]);
  const inputBufferTextRef = useRef("");
  const outputBufferTextRef = useRef("");

  // Turn-based fallback mode refs (activated seamlessly if Live WebSocket is unavailable)
  const turnModeRef = useRef(false);
  const isDisconnectedRef = useRef(true);
  const speechActiveRef = useRef(false);
  const silenceFramesRef = useRef(0);
  const speechChunksRef = useRef<Float32Array[]>([]);
  const preRollChunksRef = useRef<Float32Array[]>([]);
  const processingTurnRef = useRef(false);
  const turnHistoryRef = useRef<
    Array<{ role: "user" | "assistant"; content: string }>
  >([]);
  const speakAnimRafRef = useRef<number | null>(null);

  const callbacksRef = useRef({
    onUserTranscript,
    onAssistantTranscript,
    onSpeakingChange,
  });
  callbacksRef.current = {
    onUserTranscript,
    onAssistantTranscript,
    onSpeakingChange,
  };

  const stopOutputPlayback = useCallback(() => {
    if (speakAnimRafRef.current) {
      window.cancelAnimationFrame(speakAnimRafRef.current);
      speakAnimRafRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    if (isSpeakingRef.current) {
      isSpeakingRef.current = false;
      callbacksRef.current.onSpeakingChange?.(false);
    }
  }, []);

  const flushTranscripts = useCallback(() => {
    const userText = inputBufferTextRef.current.trim();
    if (userText) {
      callbacksRef.current.onUserTranscript?.(userText);
      inputBufferTextRef.current = "";
      setLiveInputPreview("");
    }
    const aiText = outputBufferTextRef.current.trim();
    if (aiText) {
      callbacksRef.current.onAssistantTranscript?.(aiText);
      outputBufferTextRef.current = "";
      setLiveOutputPreview("");
    }
  }, []);

  const cleanupResources = useCallback(() => {
    isDisconnectedRef.current = true;
    turnModeRef.current = false;
    speechActiveRef.current = false;
    silenceFramesRef.current = 0;
    speechChunksRef.current = [];
    preRollChunksRef.current = [];
    processingTurnRef.current = false;

    flushTranscripts();
    stopOutputPlayback();
    isSessionReadyRef.current = false;
    queuedFramesRef.current = [];

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    setAudioLevel(0);
  }, [flushTranscripts, stopOutputPlayback]);

  const disconnect = useCallback(() => {
    hasErrorRef.current = false;
    cleanupResources();
    setStatus("disconnected");
  }, [cleanupResources]);

  const scheduleAudioChunk = useCallback((base64Data: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const float32 = base64Pcm16ToFloat32(base64Data);
    if (float32.length === 0) return;

    let sum = 0;
    for (let i = 0; i < float32.length; i += 8) {
      sum += float32[i] * float32[i];
    }
    const rms = Math.sqrt(sum / Math.max(1, Math.ceil(float32.length / 8)));
    setAudioLevel((prev) => Math.max(prev * 0.5, Math.min(1, rms * 4.5)));

    let audioBuffer: AudioBuffer;
    try {
      audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(float32, 0);
    } catch {
      const resampled = resampleLinear(float32, 24000, ctx.sampleRate);
      audioBuffer = ctx.createBuffer(1, resampled.length, ctx.sampleRate);
      audioBuffer.copyToChannel(resampled, 0);
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }
    const startAt = nextStartTimeRef.current;
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    if (!isSpeakingRef.current) {
      isSpeakingRef.current = true;
      callbacksRef.current.onSpeakingChange?.(true);
      setStatus("speaking");
    }

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0 && isSpeakingRef.current) {
        isSpeakingRef.current = false;
        callbacksRef.current.onSpeakingChange?.(false);
        setStatus((curr) => (curr === "speaking" ? "listening" : curr));
      }
    };

    source.start(startAt);
  }, []);

  const playWavOrSpeechFallback = useCallback(
    async (replyText: string, audioBase64?: string | null) => {
      if (isDisconnectedRef.current) return;
      const outputCtx = outputCtxRef.current;

      const finishPlayback = () => {
        if (speakAnimRafRef.current) {
          window.cancelAnimationFrame(speakAnimRafRef.current);
          speakAnimRafRef.current = null;
        }
        isSpeakingRef.current = false;
        callbacksRef.current.onSpeakingChange?.(false);
        setAudioLevel(0);
        setLiveOutputPreview("");
        if (!isDisconnectedRef.current) {
          setStatus("listening");
        }
      };

      isSpeakingRef.current = true;
      callbacksRef.current.onSpeakingChange?.(true);
      setStatus("speaking");
      setLiveOutputPreview(replyText);

      const pulseSpeechLevel = () => {
        if (!isSpeakingRef.current || isDisconnectedRef.current) return;
        const t = performance.now() / 120;
        setAudioLevel(0.28 + Math.abs(Math.sin(t)) * 0.42);
        speakAnimRafRef.current =
          window.requestAnimationFrame(pulseSpeechLevel);
      };
      speakAnimRafRef.current = window.requestAnimationFrame(pulseSpeechLevel);

      if (audioBase64 && outputCtx) {
        try {
          if (outputCtx.state === "suspended") {
            await outputCtx.resume();
          }
          const arrayBuf = base64ToArrayBuffer(audioBase64);
          const decoded = await outputCtx.decodeAudioData(arrayBuf.slice(0));
          if (isDisconnectedRef.current) {
            finishPlayback();
            return;
          }
          const source = outputCtx.createBufferSource();
          source.buffer = decoded;
          source.connect(outputCtx.destination);
          activeSourcesRef.current.add(source);
          await new Promise<void>((resolve) => {
            source.onended = () => {
              activeSourcesRef.current.delete(source);
              resolve();
            };
            source.start(0);
          });
          finishPlayback();
          return;
        } catch {
          // Fall through cleanly to browser speech synthesis if WAV decode fails
        }
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        await new Promise<void>((resolve) => {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(replyText);
            const { voice, pitch, rate } = selectSpeechVoiceConfig(
              companionModeRef.current
            );
            if (voice) utter.voice = voice;
            utter.rate = rate;
            utter.pitch = pitch;
            utter.onend = () => resolve();
            utter.onerror = () => resolve();
            window.speechSynthesis.speak(utter);
          } catch {
            resolve();
          }
        });
      }

      finishPlayback();
    },
    []
  );

  const submitVoiceTurn = useCallback(
    async (chunks: Float32Array[]) => {
      if (isDisconnectedRef.current || processingTurnRef.current) return;
      processingTurnRef.current = true;

      try {
        const audioBase64 = encodeWavFromFloat32Chunks(chunks, 16000);
        setLiveInputPreview("Listening processed...");

        const res = await fetch("/api/voice/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64,
            mimeType: "audio/wav",
            companionMode: companionModeRef.current,
            history: turnHistoryRef.current,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          transcript?: string;
          reply?: string;
          audioBase64?: string | null;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(payload.error || "Voice response failed.");
        }

        if (isDisconnectedRef.current) return;

        const userText = payload.transcript?.trim() || "(Voice message)";
        const replyText =
          payload.reply?.trim() || "I'm listening! Tell me more.";

        setLiveInputPreview("");
        callbacksRef.current.onUserTranscript?.(userText);
        turnHistoryRef.current = [
          ...turnHistoryRef.current.slice(-6),
          { role: "user", content: userText },
          { role: "assistant", content: replyText },
        ];

        callbacksRef.current.onAssistantTranscript?.(replyText);
        await playWavOrSpeechFallback(replyText, payload.audioBase64);
      } catch (err) {
        if (!isDisconnectedRef.current) {
          hasErrorRef.current = true;
          setError(
            err instanceof Error
              ? err.message
              : "Could not process voice turn."
          );
          setStatus("error");
          cleanupResources();
        }
      } finally {
        setLiveInputPreview("");
        processingTurnRef.current = false;
      }
    },
    [cleanupResources, playWavOrSpeechFallback]
  );

  const connect = useCallback(async () => {
    const curr = statusRef.current;
    if (curr === "connecting" || curr === "listening" || curr === "speaking") {
      return;
    }

    hasErrorRef.current = false;
    isDisconnectedRef.current = false;
    turnModeRef.current = false;
    isSessionReadyRef.current = false;
    queuedFramesRef.current = [];
    turnHistoryRef.current = [];
    setError(null);
    setStatus("connecting");
    inputBufferTextRef.current = "";
    outputBufferTextRef.current = "";
    setLiveInputPreview("");
    setLiveOutputPreview("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Microphone capture is not supported in this browser context."
        );
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (isDisconnectedRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      streamRef.current = stream;

      const inputCtx = createSafeAudioContext(16000);
      const outputCtx = createSafeAudioContext(24000);
      await inputCtx.resume();
      await outputCtx.resume();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/live?companionMode=${encodeURIComponent(companionModeRef.current)}`
      );
      wsRef.current = ws;

      const activateTurnFallback = () => {
        if (isDisconnectedRef.current || turnModeRef.current) return;
        turnModeRef.current = true;
        isSessionReadyRef.current = true;
        hasErrorRef.current = false;
        setError(null);
        setStatus("listening");
      };

      processor.onaudioprocess = (event) => {
        if (isDisconnectedRef.current) return;
        const rawChannel = event.inputBuffer.getChannelData(0);
        const downsampled = downsampleBuffer(
          rawChannel,
          inputCtx.sampleRate,
          16000
        );

        let sum = 0;
        for (let i = 0; i < downsampled.length; i += 4) {
          sum += downsampled[i] * downsampled[i];
        }
        const rms = Math.sqrt(
          sum / Math.max(1, Math.ceil(downsampled.length / 4))
        );

        if (!isSpeakingRef.current) {
          setAudioLevel(Math.min(1, rms * 6));
        }

        // Turn-based VAD path if Live WebSocket switched cleanly into fallback
        if (turnModeRef.current) {
          if (processingTurnRef.current || isSpeakingRef.current) {
            speechActiveRef.current = false;
            silenceFramesRef.current = 0;
            speechChunksRef.current = [];
            return;
          }

          const copy = new Float32Array(downsampled);
          const speechThreshold = 0.018;

          if (!speechActiveRef.current) {
            preRollChunksRef.current.push(copy);
            if (preRollChunksRef.current.length > 3) {
              preRollChunksRef.current.shift();
            }
            if (rms > speechThreshold) {
              speechActiveRef.current = true;
              silenceFramesRef.current = 0;
              speechChunksRef.current = [...preRollChunksRef.current];
              setLiveInputPreview("Listening...");
            }
          } else {
            speechChunksRef.current.push(copy);
            if (rms > speechThreshold * 0.72) {
              silenceFramesRef.current = 0;
            } else {
              silenceFramesRef.current += 1;
            }

            const totalSamples = speechChunksRef.current.reduce(
              (acc, c) => acc + c.length,
              0
            );

            // End utterance after ~0.85s pause (~7 frames of 2048 samples @ 16kHz) or max 10s
            if (silenceFramesRef.current >= 7 || totalSamples >= 16000 * 10) {
              const captured = speechChunksRef.current;
              speechActiveRef.current = false;
              silenceFramesRef.current = 0;
              speechChunksRef.current = [];
              preRollChunksRef.current = [];
              if (totalSamples >= 4000) {
                void submitVoiceTurn(captured);
              } else {
                setLiveInputPreview("");
              }
            }
          }
          return;
        }

        // Native WebSocket Gemini Live API streaming path
        if (ws.readyState !== WebSocket.OPEN) return;
        const base64 = float32ToBase64Pcm16(downsampled);
        if (!isSessionReadyRef.current) {
          if (queuedFramesRef.current.length < 15) {
            queuedFramesRef.current.push(base64);
          }
          return;
        }
        try {
          ws.send(JSON.stringify({ audio: base64 }));
        } catch {
          // Ignore send errors on closing socket
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            message?: string;
          };

          if (msg.type === "ready") {
            isSessionReadyRef.current = true;
            setStatus("listening");
            while (
              queuedFramesRef.current.length > 0 &&
              ws.readyState === WebSocket.OPEN
            ) {
              const frame = queuedFramesRef.current.shift();
              if (frame) {
                try {
                  ws.send(JSON.stringify({ audio: frame }));
                } catch {
                  break;
                }
              }
            }
          } else if (msg.type === "fallbackRequired") {
            activateTurnFallback();
          } else if (msg.type === "audio" && msg.data) {
            scheduleAudioChunk(msg.data);
          } else if (msg.type === "inputTranscript" && msg.text) {
            inputBufferTextRef.current += msg.text;
            setLiveInputPreview(inputBufferTextRef.current);
          } else if (msg.type === "outputTranscript" && msg.text) {
            if (inputBufferTextRef.current.trim()) {
              callbacksRef.current.onUserTranscript?.(
                inputBufferTextRef.current.trim()
              );
              inputBufferTextRef.current = "";
              setLiveInputPreview("");
            }
            outputBufferTextRef.current += msg.text;
            setLiveOutputPreview(outputBufferTextRef.current);
          } else if (msg.type === "turnComplete") {
            flushTranscripts();
          } else if (msg.type === "interrupted") {
            stopOutputPlayback();
            flushTranscripts();
          } else if (msg.type === "error") {
            if (!isSessionReadyRef.current && !turnModeRef.current) {
              activateTurnFallback();
              return;
            }
            hasErrorRef.current = true;
            setError(msg.message || "Voice connection encountered an error.");
            setStatus("error");
            cleanupResources();
          } else if (msg.type === "closed") {
            if (turnModeRef.current) return;
            cleanupResources();
            if (!hasErrorRef.current) {
              setStatus("disconnected");
            }
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        if (!isSessionReadyRef.current && !isDisconnectedRef.current) {
          activateTurnFallback();
          return;
        }
        hasErrorRef.current = true;
        setError("Could not connect to the live voice channel.");
        setStatus("error");
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          if (!isSessionReadyRef.current && !isDisconnectedRef.current) {
            activateTurnFallback();
            return;
          }
          if (turnModeRef.current) {
            return;
          }
          cleanupResources();
          if (!hasErrorRef.current) {
            setStatus("disconnected");
          }
        }
      };
    } catch (err) {
      hasErrorRef.current = true;
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to access microphone for direct talk.";
      setError(msg);
      cleanupResources();
      setStatus("error");
    }
  }, [
    cleanupResources,
    flushTranscripts,
    scheduleAudioChunk,
    stopOutputPlayback,
    submitVoiceTurn,
  ]);

  useEffect(() => {
    const ws = wsRef.current;
    if (
      ws &&
      ws.readyState === WebSocket.OPEN &&
      isSessionReadyRef.current &&
      !turnModeRef.current
    ) {
      try {
        stopOutputPlayback();
        ws.send(JSON.stringify({ switchMode: companionMode }));
      } catch {
        // Ignore transient mode-switch send error
      }
    }
  }, [companionMode, stopOutputPlayback]);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    status,
    error,
    audioLevel,
    liveInputPreview,
    liveOutputPreview,
    connect,
    disconnect,
    clearError: () => {
      hasErrorRef.current = false;
      setError(null);
      if (statusRef.current === "error") setStatus("disconnected");
    },
  };
}
