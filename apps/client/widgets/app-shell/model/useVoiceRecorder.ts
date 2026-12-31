'use client';

import { toast } from '@repo/ui-composition';
import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';

import { apiClient } from '@/shared/api';

const MAX_RECORDING_SECONDS = 60;
const MIN_RECORDING_MS = 300;
const SPEECH_PEAK_THRESHOLD = 0.015;
const PREFERRED_MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'] as const;

export type VoiceRecorderStatus = 'idle' | 'recording' | 'transcribing';

const pickSupportedMimeType = (): string | undefined => {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  return PREFERRED_MIME_TYPES.find((mime) => MediaRecorder.isTypeSupported(mime));
};

const extensionForMime = (mime: string): string => {
  const lower = mime.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
};

const extractServerError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as { message?: string | string[] } | undefined)?.message;
    if (typeof message === 'string' && message.trim()) return message;
    if (Array.isArray(message) && typeof message[0] === 'string' && message[0].trim()) return message[0];
  }
  return fallback;
};

/** MediaRecorder로 음성을 녹음해 서버 STT(/ai/transcribe)로 텍스트 변환한다. */
export const useVoiceRecorder = ({ ledgerId }: { ledgerId: string | null | undefined }) => {
  const [status, setStatus] = useState<VoiceRecorderStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const cancelledRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const meterTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const detectedSpeechRef = useRef(true);
  const onTranscribedRef = useRef<((text: string) => void) | null>(null);

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterTimerRef.current) {
      clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  }, []);

  useEffect(
    () => () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // 언마운트 중 stop 예외는 무시한다.
        }
      }
      cleanupMedia();
    },
    [cleanupMedia]
  );

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    cancelledRef.current = false;
    recorder.stop();
  }, []);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // 취소 중 stop 예외는 무시한다.
      }
    }
    cleanupMedia();
    setElapsedSec(0);
    setStatus('idle');
  }, [cleanupMedia]);

  const start = useCallback(
    async (onTranscribed: (text: string) => void) => {
      if (status !== 'idle' || !ledgerId) return;
      onTranscribedRef.current = onTranscribed;
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      toast({ variant: 'destructive', title: '이 브라우저에서는 음성 입력을 지원하지 않아요.' });
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        toast({ variant: 'destructive', title: '마이크 권한을 허용해 주세요.' });
      } else if (name === 'NotFoundError') {
        toast({ variant: 'destructive', title: '사용할 수 있는 마이크가 없어요.' });
      } else {
        toast({ variant: 'destructive', title: '마이크를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.' });
      }
      return;
    }

    const mimeType = pickSupportedMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      for (const track of stream.getTracks()) track.stop();
      toast({ variant: 'destructive', title: '이 브라우저에서는 음성 녹음을 시작할 수 없어요.' });
      return;
    }

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];
    cancelledRef.current = false;
    startedAtRef.current = Date.now();
    detectedSpeechRef.current = true;
    setElapsedSec(0);
    setStatus('recording');

    // 무음 녹음 시 STT 모델이 환각 문장을 생성하지 않도록 실제 음성 입력 여부를 측정한다.
    const AudioCtx = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      try {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        audioCtxRef.current = ctx;
        detectedSpeechRef.current = false;
        meterTimerRef.current = setInterval(() => {
          if (detectedSpeechRef.current) return;
          analyser.getByteTimeDomainData(samples);
          for (let i = 0; i < samples.length; i++) {
            const amplitude = Math.abs((samples[i]! - 128) / 128);
            if (amplitude >= SPEECH_PEAK_THRESHOLD) {
              detectedSpeechRef.current = true;
              break;
            }
          }
        }, 100);
      } catch {
        detectedSpeechRef.current = true;
      }
    }

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
    };

    recorder.onerror = () => {
      cleanupMedia();
      setElapsedSec(0);
      setStatus('idle');
      toast({ variant: 'destructive', title: '음성 녹음 중 오류가 발생했어요.' });
    };

    recorder.onstop = async () => {
      const wasCancelled = cancelledRef.current;
      const hadSpeech = detectedSpeechRef.current;
      const durationMs = Date.now() - startedAtRef.current;
      const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
      const chunks = [...chunksRef.current];
      cleanupMedia();
      setElapsedSec(0);

      if (wasCancelled) {
        setStatus('idle');
        return;
      }

      const blob = new Blob(chunks, { type: recordedMime });
      if (durationMs < MIN_RECORDING_MS || blob.size === 0) {
        setStatus('idle');
        toast({ variant: 'destructive', title: '음성이 너무 짧아요. 조금 더 길게 말씀해 주세요.' });
        return;
      }
      if (!hadSpeech) {
        setStatus('idle');
        toast({ variant: 'destructive', title: '목소리가 들리지 않았어요. 다시 말씀해 주세요.' });
        return;
      }

      setStatus('transcribing');
      try {
        const formData = new FormData();
        formData.append('file', blob, `voice.${extensionForMime(recordedMime)}`);
        const { data } = await apiClient.post<{ text: string }>(`/ledgers/${ledgerId}/ai/transcribe`, formData, {
          errorNotice: 'handled',
          timeout: 35_000
        });
        const text = data?.text?.trim() ?? '';
        setStatus('idle');
        if (!text) {
          toast({ variant: 'destructive', title: '음성을 인식하지 못했어요. 다시 말씀해 주세요.' });
          return;
        }
        onTranscribedRef.current?.(text);
      } catch (error) {
        setStatus('idle');
        toast({ variant: 'destructive', title: extractServerError(error, '음성을 변환하지 못했어요. 잠시 후 다시 시도해 주세요.') });
      }
    };

    timerRef.current = setInterval(() => {
      const next = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSec(next);
      if (next >= MAX_RECORDING_SECONDS) {
        stop();
      }
    }, 500);

    recorder.start();
    },
    [cleanupMedia, ledgerId, status, stop]
  );

  return {
    status,
    elapsedSec,
    start,
    stop,
    cancel
  };
};
