import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { IOSOutputFormat, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { File } from 'expo-file-system';
import { useAction } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { api } from '../../convex/_generated/api';

/** The server refuses anything longer than ~60 s (convex/chatMedia.ts). */
export const MAX_VOICE_SECONDS = 60;
/** Shorter than this is a slip of the finger. */
const MIN_VOICE_MS = 700;

/** Speech in mono at 32 kbps: ~4 KB a second, and as clear to the transcriber as a big file. */
const SPEECH: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 24000,
  numberOfChannels: 1,
  bitRate: 32000,
  android: { outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: 64, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: { mimeType: 'audio/webm', bitsPerSecond: 32000 },
};

export type VoiceStatus = 'idle' | 'recording' | 'transcribing';

function deleteRecording(uri: string | null) {
  if (!uri) return;
  try {
    new File(uri).delete();
  } catch { /* the system clears the cache anyway */ }
}

/**
 * Record a voice message and turn it into text on the server (convex/voice.ts).
 * The recording is deleted from the phone right after. Recording stops by
 * itself after a minute, and is dropped when the app goes to the background.
 */
export function useVoiceMessage(on: {
  text: (text: string) => void;
  /** 'blocked': no microphone permission; 'unclear': nothing was said; otherwise the error. */
  error: (reason: 'blocked' | 'unclear' | { error: unknown }) => void;
}) {
  const { i18n } = useTranslation();
  const recorder = useAudioRecorder(SPEECH);
  const transcribe = useAction(api.voice.transcribe);
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [seconds, setSeconds] = useState(0);
  const statusRef = useRef<VoiceStatus>('idle');
  const startedAt = useRef(0);
  /** Goes up with every recording started or dropped, so a late reply of an old one is ignored. */
  const take = useRef(0);
  const handlers = useRef(on);
  handlers.current = on;

  const change = useCallback((next: VoiceStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const stopRecorder = useCallback(async (): Promise<string | null> => {
    try {
      await recorder.stop();
      return recorder.uri;
    } catch {
      return null; // stopped before any sound was written
    } finally {
      if (Platform.OS === 'ios') setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    }
  }, [recorder]);

  const start = useCallback(async () => {
    if (statusRef.current !== 'idle') return;
    const id = ++take.current;
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        if (!permission.canAskAgain) handlers.current.error('blocked');
        return;
      }
      if (id !== take.current) return;
      if (Platform.OS === 'ios') await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (id !== take.current) return;
      recorder.record();
      startedAt.current = Date.now();
      setSeconds(0);
      change('recording');
    } catch (error) {
      if (id !== take.current) return;
      change('idle');
      handlers.current.error({ error });
    }
  }, [change, recorder]);

  const cancel = useCallback(async () => {
    if (statusRef.current === 'idle') return;
    take.current++;
    const recording = statusRef.current === 'recording';
    change('idle');
    if (recording) deleteRecording(await stopRecorder());
  }, [change, stopRecorder]);

  const finish = useCallback(async () => {
    if (statusRef.current !== 'recording') return;
    if (Date.now() - startedAt.current < MIN_VOICE_MS) {
      await cancel();
      return;
    }
    const id = take.current;
    change('transcribing');
    const uri = await stopRecorder();
    try {
      if (!uri) throw new Error('No recording');
      const audio = await new File(uri).arrayBuffer();
      const text = await transcribe({ audio, language: i18n.language });
      if (id !== take.current) return;
      change('idle');
      if (text) handlers.current.text(text);
      else handlers.current.error('unclear');
    } catch (error) {
      if (id !== take.current) return;
      change('idle');
      handlers.current.error({ error });
    } finally {
      deleteRecording(uri);
    }
  }, [cancel, change, i18n.language, stopRecorder, transcribe]);

  // The clock, and the one-minute limit.
  useEffect(() => {
    if (status !== 'recording') return;
    const timer = setInterval(() => {
      const elapsed = (Date.now() - startedAt.current) / 1000;
      setSeconds(Math.min(MAX_VOICE_SECONDS, Math.floor(elapsed)));
      if (elapsed >= MAX_VOICE_SECONDS) finish();
    }, 250);
    return () => clearInterval(timer);
  }, [status, finish]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background' && statusRef.current === 'recording') cancel();
    });
    return () => sub.remove();
  }, [cancel]);

  // Leaving the chat: the recorder itself is released by useAudioRecorder.
  useEffect(() => () => { take.current++; }, []);

  return { status, seconds, start, finish, cancel };
}
