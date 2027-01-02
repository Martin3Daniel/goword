import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export async function nativeSpeechAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const result = await SpeechRecognition.available();
    return result.available === true;
  } catch {
    return false;
  }
}

export async function listenNativeOnce(language: string): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;

  try {
    const status = await SpeechRecognition.requestPermissions();
    if (status.speechRecognition !== 'granted') {
      throw new Error(
        'Microphone permission is required for voice dictation. Enable microphone access for GoWord in Android settings and try again.',
      );
    }

    const result = await SpeechRecognition.start({
      language,
      maxResults: 1,
      partialResults: false,
      popup: false,
    });
    const matches = result.matches ?? [];
    const text = matches.map((item) => item.trim()).filter(Boolean).join(' ').trim();
    return text || null;
  } catch (error) {
    if (error instanceof Error && error.message) throw error;
    throw new Error('Native speech recognition failed. Try again or use Type.');
  }
}