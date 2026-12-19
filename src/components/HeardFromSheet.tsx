import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { Typography } from './Typography';
import { Chip } from './Chip';
import { Button } from './Button';
import { useTheme } from '../context/ThemeContext';
import { borderRadius, ThemeColors } from '../theme/colors';
import { setUserProperty, track } from '../services/analytics';

const ANSWERED_KEY = '@repai_heard_from';
/** Waits for the opening animation to finish (2.5 s on a first launch). */
const SHOW_AFTER_MS = 3200;

const SOURCES = ['tiktok', 'instagram', 'youtube', 'friend', 'creator', 'playStore', 'reddit', 'website', 'other'] as const;
type Source = (typeof SOURCES)[number];

/**
 * One question, once: "How did you hear about RepAI?". The answer goes to the usage
 * statistics, so we know which channels bring people. Skipping is fine and counts too.
 */
export const HeardFromSheet: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const [visible, setVisible] = useState(false);
  const [creator, setCreator] = useState(false);
  const [creatorName, setCreatorName] = useState('');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    AsyncStorage.getItem(ANSWERED_KEY)
      .then(answered => {
        if (!answered) timer = setTimeout(() => setVisible(true), SHOW_AFTER_MS);
      })
      .catch(() => {});
    return () => clearTimeout(timer);
  }, []);

  const save = (source: Source | 'skipped', name?: string) => {
    setVisible(false);
    AsyncStorage.setItem(ANSWERED_KEY, source).catch(() => {});
    if (source === 'skipped') {
      track('referral_source', { source });
      return;
    }
    setUserProperty('heard_from', source);
    // A creator's name, trimmed to fit Firebase's 100-character limit.
    track('referral_source', { source, creator: name?.trim().toLowerCase().slice(0, 60) || undefined });
  };

  const pick = (source: Source) => {
    if (source === 'creator') setCreator(true);
    else save(source);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => save('skipped')} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => save('skipped')} accessibilityLabel={t('heardFrom.skip')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.handle, { backgroundColor: colors.border }]} />
          <Typography variant="h3">{t('heardFrom.title')}</Typography>
          <Typography variant="bodySmall" color={colors.textSecondary} style={{ marginTop: 4 }}>
            {t('heardFrom.subtitle')}
          </Typography>

          {creator ? (
            <View style={{ marginTop: 16 }}>
              <TextInput
                value={creatorName}
                onChangeText={setCreatorName}
                placeholder={t('heardFrom.creatorName')}
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceLight }]}
                autoFocus
                maxLength={60}
                returnKeyType="done"
                onSubmitEditing={() => save('creator', creatorName)}
              />
              <Button title={t('heardFrom.done')} onPress={() => save('creator', creatorName)} fullWidth style={{ marginTop: 12 }} />
            </View>
          ) : (
            <View style={styles.options}>
              {SOURCES.map(source => (
                <Chip key={source} label={t(`heardFrom.${source}`)} onPress={() => pick(source)} />
              ))}
            </View>
          )}

          <Pressable onPress={() => save('skipped')} style={styles.skip} accessibilityRole="button" hitSlop={10}>
            <Typography variant="bodySmall" color={colors.textMuted}>
              {t('heardFrom.skip')}
            </Typography>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
    sheet: {
      borderTopLeftRadius: borderRadius.xl,
      borderTopRightRadius: borderRadius.xl,
      borderWidth: 1,
      borderBottomWidth: 0,
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 28,
    },
    handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
    input: { borderWidth: 1, borderRadius: borderRadius.m, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
    skip: { alignSelf: 'center', marginTop: 18 },
  });
