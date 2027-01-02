'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Capacitor } from '@capacitor/core';
import {
  appendFinalTranscript,
  buildDictationTranscript,
} from '@/services/speechTranscript';
import { listenNativeOnce, nativeSpeechAvailable } from './native-speech';

type DictationStatus = 'idle' | 'listening' | 'paused' | 'error';

interface Options {
  language?: string;
}

const MAX_RESTARTS = 40;

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function webSpeechConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

function speechErrorMessage(error: string): string {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone or speech recognition permission is blocked. Allow microphone access for this site or app, then try again.';
    case 'audio-capture':
      return 'No microphone was found. Connect a microphone and try again.';
    case 'network':
    case 'network-timeout':
      return 'Speech recognition needs a network connection. Check your connection and try again.';
    case 'language-not-supported':
      return 'This language is not supported by the speech recognizer.';
    case 'no-speech':
      return 'I did not hear anything. Try again and speak clearly.';
    case 'aborted':
      return 'Dictation was stopped.';
    default:
      return 'Speech recognition failed. Try again or use Type.';
  }
}

function getSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(webSpeechConstructor()) || Capacitor.isNativePlatform();
}

export function useSpeechDictation({ language = 'en-US' }: Options = {}) {
  const [transcript, setTranscript] = useState('');
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const supported = useSyncExternalStore(
    () => () => {},
    getSupported,
    () => false,
  );

  const finalRef = useRef('');
  const interimRef = useRef('');
  const transcriptRef = useRef('');
  const historyRef = useRef<string[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const listeningRef = useRef(false);
  const pausedRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const restartCountRef = useRef(0);
  const restartScheduledRef = useRef(false);
  const webTimerRef = useRef<number | null>(null);
  const nativeTimerRef = useRef<number | null>(null);
  const nativeAvailableRef = useRef(false);
  const webSupportedRef = useRef(false);
  const startWebRef = useRef<() => void>(() => {});
  const runNativeRef = useRef<() => Promise<void>>(async () => {});
  const languageRef = useRef(language);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const clearTimers = useCallback(() => {
    if (webTimerRef.current !== null) {
      window.clearTimeout(webTimerRef.current);
      webTimerRef.current = null;
    }
    if (nativeTimerRef.current !== null) {
      window.clearTimeout(nativeTimerRef.current);
      nativeTimerRef.current = null;
    }
    restartScheduledRef.current = false;
  }, []);

  const commitTranscript = useCallback((nextFinal: string, nextInterim = '') => {
    finalRef.current = nextFinal;
    interimRef.current = nextInterim;
    const next = buildDictationTranscript(nextFinal, nextInterim);
    transcriptRef.current = next;
    setTranscript(next);
  }, []);

  const pushHistory = useCallback(() => {
    historyRef.current = [...historyRef.current, transcriptRef.current].slice(-20);
  }, []);

  const stopRecognition = useCallback(() => {
    stopRequestedRef.current = true;
    pausedRef.current = false;
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop failures before the recognizer starts.
      }
    }
    listeningRef.current = false;
    setStatus('idle');
  }, [clearTimers]);

  const pause = useCallback(() => {
    if (!listeningRef.current) return;
    pausedRef.current = true;
    stopRequestedRef.current = true;
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore pause failures before the recognizer starts.
      }
    }
    listeningRef.current = false;
    setStatus('paused');
  }, [clearTimers]);

  const scheduleWebRestart = useCallback(
    (delay = 300) => {
      if (stopRequestedRef.current || pausedRef.current || restartScheduledRef.current) return;
      restartCountRef.current += 1;
      if (restartCountRef.current > MAX_RESTARTS) {
        listeningRef.current = false;
        setStatus('error');
        setError('Speech recognition stopped after too many restarts. Check your connection and try again.');
        return;
      }
      restartScheduledRef.current = true;
      if (webTimerRef.current !== null) window.clearTimeout(webTimerRef.current);
      webTimerRef.current = window.setTimeout(() => {
        webTimerRef.current = null;
        restartScheduledRef.current = false;
        if (stopRequestedRef.current || pausedRef.current) return;
        startWebRef.current();
      }, delay);
    },
    [],
  );

  const startWeb = useCallback(() => {
    const Recognition = webSpeechConstructor();
    if (!Recognition) {
      listeningRef.current = false;
      setStatus('error');
      setError('Speech recognition is not available in this browser.');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort failures before the recognizer starts.
      }
    }

    const recognition = new Recognition();
    recognitionRef.current = recognition;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = languageRef.current;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const finals: string[] = [];
      let interim = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const value = result?.[0]?.transcript ?? '';
        if (result.isFinal) finals.push(value);
        else interim = value;
      }

      if (finals.length > 0) {
        pushHistory();
        const nextFinal = finals.reduce(
          (accumulator, item) => appendFinalTranscript(accumulator, item),
          finalRef.current,
        );
        commitTranscript(nextFinal, '');
      } else if (interim) {
        interimRef.current = interim;
        setTranscript(buildDictationTranscript(finalRef.current, interim));
      }
    };

    recognition.onerror = (event: { error?: string }) => {
      const code = String(event?.error ?? 'unknown');
      if (code === 'no-speech' || code === 'aborted') {
        if (stopRequestedRef.current || pausedRef.current) return;
        scheduleWebRestart(500);
        return;
      }
      stopRequestedRef.current = true;
      listeningRef.current = false;
      setStatus('error');
      setError(speechErrorMessage(code));
    };

    recognition.onend = () => {
      if (stopRequestedRef.current || pausedRef.current) {
        listeningRef.current = false;
        setStatus((current) =>
          current === 'error' ? current : pausedRef.current ? 'paused' : 'idle',
        );
        return;
      }
      scheduleWebRestart(300);
    };

    try {
      recognition.start();
    } catch (error) {
      listeningRef.current = false;
      setStatus('error');
      setError(error instanceof Error ? error.message : 'Could not start speech recognition.');
    }
  }, [commitTranscript, pushHistory, scheduleWebRestart]);

  const appendFinal = useCallback(
    (segment: string) => {
      const clean = segment.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      pushHistory();
      commitTranscript(appendFinalTranscript(finalRef.current, clean), '');
    },
    [commitTranscript, pushHistory],
  );

  const runNative = useCallback(async () => {
    if (stopRequestedRef.current || pausedRef.current) return;
    try {
      const text = await listenNativeOnce(languageRef.current);
      if (stopRequestedRef.current || pausedRef.current) return;
      if (text) {
        appendFinal(text);
      } else {
        restartCountRef.current += 1;
        if (restartCountRef.current > MAX_RESTARTS) {
          listeningRef.current = false;
          setStatus('error');
          setError('Speech recognition kept returning no text. Check your microphone and try again.');
          return;
        }
      }
      if (!stopRequestedRef.current && !pausedRef.current) {
        nativeTimerRef.current = window.setTimeout(() => {
          nativeTimerRef.current = null;
          void runNativeRef.current();
        }, 300);
      }
    } catch (error) {
      if (stopRequestedRef.current || pausedRef.current) return;
      if (webSupportedRef.current) {
        startWebRef.current();
        return;
      }
      listeningRef.current = false;
      setStatus('error');
      setError(
        error instanceof Error
          ? error.message
          : 'Native speech recognition failed. Try again or use Type.',
      );
    }
  }, [appendFinal]);

  useEffect(() => {
    startWebRef.current = startWeb;
    runNativeRef.current = runNative;
  }, [runNative, startWeb]);

  useEffect(() => {
    webSupportedRef.current =
      typeof window !== 'undefined' && Boolean(webSpeechConstructor());
    nativeAvailableRef.current = Capacitor.isNativePlatform();

    return () => {
      stopRecognition();
    };
  }, [stopRecognition]);

  const start = useCallback(async () => {
    if (listeningRef.current) return;
    const web = typeof window !== 'undefined' && Boolean(webSpeechConstructor());
    let nativeAvailable = false;
    if (Capacitor.isNativePlatform()) {
      nativeAvailable = await nativeSpeechAvailable().catch(() => false);
    }
    nativeAvailableRef.current = nativeAvailable;
    const available = web || nativeAvailable;
    if (!available) {
      setStatus('error');
      setError('Speech recognition is not available on this device or browser.');
      return;
    }

    stopRequestedRef.current = false;
    pausedRef.current = false;
    restartCountRef.current = 0;
    setError(null);
    setStatus('listening');
    listeningRef.current = true;

    if (Capacitor.isNativePlatform() && nativeAvailable) {
      await runNativeRef.current();
    } else {
      startWebRef.current();
    }
  }, []);

  const resume = useCallback(async () => {
    if (!pausedRef.current) return;
    const web = typeof window !== 'undefined' && Boolean(webSpeechConstructor());
    const nativeAvailable =
      Capacitor.isNativePlatform() && nativeAvailableRef.current;
    const available = web || nativeAvailable;
    if (!available) {
      setStatus('error');
      setError('Speech recognition is not available on this device or browser.');
      return;
    }

    pausedRef.current = false;
    stopRequestedRef.current = false;
    restartCountRef.current = 0;
    setError(null);
    setStatus('listening');
    listeningRef.current = true;

    if (Capacitor.isNativePlatform() && nativeAvailable) {
      await runNativeRef.current();
    } else {
      startWebRef.current();
    }
  }, []);

  const stop = useCallback(() => {
    stopRecognition();
  }, [stopRecognition]);

  const undo = useCallback(() => {
    if (listeningRef.current) return;
    const previous = historyRef.current.pop();
    if (previous == null) return;
    commitTranscript(previous, '');
    setError(null);
  }, [commitTranscript]);

  const clear = useCallback(() => {
    pushHistory();
    stopRecognition();
    commitTranscript('', '');
    setStatus('idle');
    setError(null);
  }, [commitTranscript, pushHistory, stopRecognition]);

  const reset = useCallback(() => {
    stopRequestedRef.current = true;
    pausedRef.current = false;
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort failures during reset.
      }
    }
    listeningRef.current = false;
    finalRef.current = '';
    interimRef.current = '';
    transcriptRef.current = '';
    historyRef.current = [];
    setTranscript('');
    setStatus('idle');
    setError(null);
  }, [clearTimers]);

  const setManualTranscript = useCallback(
    (value: string) => {
      if (value === transcriptRef.current) return;
      pushHistory();
      commitTranscript(value, '');
    },
    [commitTranscript, pushHistory],
  );

  return {
    transcript,
    status,
    error,
    supported,
    start,
    stop,
    pause,
    resume,
    undo,
    clear,
    reset,
    setManualTranscript,
    appendFinal,
  };
}