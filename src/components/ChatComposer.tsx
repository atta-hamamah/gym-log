/**
 * The box to write to the AI, in the crew chats and on the workout screen:
 * text, a voice message (sent as text) or a photo.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, I18nManager, Linking, StyleProp, StyleSheet, TextInput, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Camera, ImagePlus, Images, Mic, X } from 'lucide-react-native';
import { Typography } from './Typography';
import { Chip } from './Chip';
import { useTheme } from '../context/ThemeContext';
import type { ThemeColors } from '../theme/colors';
import type { ToneColors } from '../theme/tones';
import { pickChatPhoto, type ChatPhoto, type PhotoSource } from '../services/chatPhoto';
import { MAX_VOICE_SECONDS, useVoiceMessage } from '../hooks/useVoiceMessage';
import { chatMediaError } from '../utils/aiErrors';

export interface OutgoingMessage {
  text: string;
  photo?: ChatPhoto;
  /** The text was spoken. */
  voice?: boolean;
}

interface ChatComposerProps {
  placeholder: string;
  tone: ToneColors;
  /** The AI is answering: writing is fine, sending waits. */
  sending: boolean;
  /**
   * Send the message. Resolves to false when the server refused it (a limit,
   * no subscription...): it goes back in the box, so nothing is lost.
   */
  onSend: (message: OutgoingMessage) => Promise<boolean>;
  maxLength?: number;
  style?: StyleProp<ViewStyle>;
}

interface Notice {
  text: string;
  /** Offer the phone's settings, where the permission can be turned on. */
  settings?: boolean;
}

const NOTICE_MS = 7000;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const ChatComposer: React.FC<ChatComposerProps> = ({ placeholder, tone, sending, onSend, maxLength = 500, style }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const [input, setInput] = useState('');
  const [photo, setPhoto] = useState<ChatPhoto | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const submit = useCallback(async (message: OutgoingMessage) => {
    setInput('');
    setPhoto(null);
    setChoosing(false);
    setNotice(null);
    if (await onSend(message)) return;
    setInput(current => current || message.text);
    setPhoto(current => current ?? message.photo ?? null);
  }, [onSend]);

  const voice = useVoiceMessage({
    text: text => submit({ text, voice: true, ...(photo ? { photo } : {}) }),
    error: reason => {
      if (reason === 'blocked') setNotice({ text: t('chatMedia.micBlocked'), settings: true });
      else if (reason === 'unclear') setNotice({ text: t('chatMedia.voiceUnclear') });
      else setNotice({ text: chatMediaError(reason.error, t) ?? t('chatMedia.voiceFailed') });
    },
  });

  const addPhoto = async (source: PhotoSource) => {
    setPicking(true);
    const result = await pickChatPhoto(source);
    setPicking(false);
    if (!result) return;
    if ('photo' in result) {
      setPhoto(result.photo);
      setChoosing(false);
      setNotice(null);
    } else {
      setNotice(result.error === 'blocked'
        ? { text: t('chatMedia.cameraBlocked'), settings: true }
        : { text: t('chatMedia.photoFailed') });
    }
  };

  const text = input.trim();
  const hasMessage = !!text || !!photo;
  const recording = voice.status === 'recording';

  return (
    <View style={style}>
      {notice ? (
        <View style={styles.notice} accessibilityLiveRegion="polite">
          <Typography variant="caption" color={colors.textSecondary} style={{ flex: 1 }}>{notice.text}</Typography>
          {notice.settings ? (
            <TouchableOpacity onPress={() => Linking.openSettings()} accessibilityRole="button" hitSlop={8}>
              <Typography variant="caption" bold color={tone.fg}>{t('chatMedia.openSettings')}</Typography>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {choosing && !photo && voice.status === 'idle' ? (
        <View style={styles.sources}>
          <Chip label={t('chatMedia.camera')} icon={c => <Camera color={c} size={15} />} onPress={() => addPhoto('camera')} disabled={picking} />
          <Chip label={t('chatMedia.gallery')} icon={c => <Images color={c} size={15} />} onPress={() => addPhoto('library')} disabled={picking} />
          {picking ? <ActivityIndicator size="small" color={tone.fg} /> : null}
        </View>
      ) : null}

      {photo ? (
        <View style={styles.preview}>
          <Image source={{ uri: photo.uri }} style={styles.previewImage} contentFit="cover" accessibilityLabel={t('chatMedia.photo')} />
          <TouchableOpacity style={styles.previewRemove} onPress={() => setPhoto(null)} accessibilityRole="button" accessibilityLabel={t('chatMedia.removePhoto')} hitSlop={10}>
            <X color={colors.background} size={13} strokeWidth={3} />
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.box}>
        {voice.status === 'idle' ? (
          <>
            <TouchableOpacity
              style={styles.button}
              onPress={() => setChoosing(open => !open)}
              disabled={!!photo}
              accessibilityRole="button"
              accessibilityState={{ expanded: choosing }}
              accessibilityLabel={t('chatMedia.attach')}
            >
              <ImagePlus color={photo ? colors.textMuted : choosing ? tone.fg : colors.textSecondary} size={20} />
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={maxLength}
            />
          </>
        ) : (
          <>
            <TouchableOpacity style={styles.button} onPress={voice.cancel} accessibilityRole="button" accessibilityLabel={t('chatMedia.cancelRecording')}>
              <X color={colors.textSecondary} size={20} />
            </TouchableOpacity>
            <View style={styles.recording} accessibilityLiveRegion="polite">
              {recording ? <View style={styles.dot} /> : <ActivityIndicator size="small" color={tone.fg} />}
              <Typography variant="bodySmall" color={colors.textSecondary} numberOfLines={1} style={{ flex: 1 }}>
                {recording ? t('chatMedia.listening') : t('chatMedia.transcribing')}
              </Typography>
              {recording ? (
                <Typography variant="bodySmall" color={voice.seconds >= MAX_VOICE_SECONDS - 10 ? colors.error : colors.text} style={styles.clock}>
                  {clock(voice.seconds)}
                </Typography>
              ) : null}
            </View>
          </>
        )}

        {hasMessage || recording || voice.status === 'transcribing' ? (
          <SendButton
            label={recording ? t('chatMedia.sendRecording') : t('aiChat.send')}
            enabled={recording ? !sending : hasMessage && !sending && voice.status === 'idle'}
            onPress={() => (recording ? voice.finish() : submit({ text, ...(photo ? { photo } : {}) }))}
            tone={tone}
            colors={colors}
            icon={c => <ArrowUp color={c} size={19} strokeWidth={2.6} />}
          />
        ) : (
          <SendButton
            label={t('chatMedia.record')}
            enabled={!sending}
            onPress={voice.start}
            tone={tone}
            colors={colors}
            icon={c => <Mic color={c} size={19} strokeWidth={2.2} />}
          />
        )}
      </View>
    </View>
  );
};

const SendButton = ({ label, enabled, onPress, tone, colors, icon }: {
  label: string;
  enabled: boolean;
  onPress: () => void;
  tone: ToneColors;
  colors: ThemeColors;
  icon: (color: string) => React.ReactNode;
}) => (
  <TouchableOpacity
    style={[sendStyle, { backgroundColor: enabled ? tone.fill : colors.surfaceLight }]}
    onPress={onPress}
    disabled={!enabled}
    accessibilityRole="button"
    accessibilityLabel={label}
  >
    {icon(enabled ? tone.onFill : colors.textMuted)}
  </TouchableOpacity>
);

const sendStyle: ViewStyle = { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' };

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingBottom: 8 },
  sources: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  preview: { alignSelf: 'flex-start', marginBottom: 8 },
  previewImage: { width: 72, height: 72, borderRadius: 14, backgroundColor: colors.surfaceLight },
  previewRemove: {
    position: 'absolute',
    top: -6,
    end: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text,
  },
  box: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 5,
  },
  button: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 38, maxHeight: 110, paddingVertical: 9, fontSize: 16, color: colors.text, textAlign: I18nManager.isRTL ? 'right' : 'left' },
  recording: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 10, paddingEnd: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error },
  clock: { fontVariant: ['tabular-nums'], fontWeight: '700' },
});
