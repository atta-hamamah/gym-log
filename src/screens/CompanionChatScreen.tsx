import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAction, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useTranslation } from 'react-i18next';
import { Bell, Flag, Mic, MessageCircle, MoreVertical, PauseCircle, PlayCircle, Trash2 } from 'lucide-react-native';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { ScreenLayout } from '../components/ScreenLayout';
import { Typography } from '../components/Typography';
import { IconButton } from '../components/IconButton';
import { Button } from '../components/Button';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { ChatComposer, type OutgoingMessage } from '../components/ChatComposer';
import { ChatCards, ChatPhotoView, type ChatCard } from '../components/ChatMedia';
import { CrewAvatar } from '../components/CrewAvatar';
import { BackArrow, ForwardChevron } from '../components/DirectionalIcons';
import { useTheme } from '../context/ThemeContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useWorkout } from '../context/WorkoutContext';
import { useNotifications } from '../context/NotificationsContext';
import { toCloudWorkout } from '../services/cloudSync';
import { borderRadius, ThemeColors } from '../theme/colors';
import { toneColors } from '../theme/tones';
import { chatMediaError, messageRefused } from '../utils/aiErrors';
import { chatTime, dayLabel, differentDay } from '../companions/format';
import { CREW_INFO, isCrewId, type CrewId } from '../companions/roster';

const PAGE = 80;
/** Offline, Convex keeps retrying quietly: after this long, say the report didn't go through. */
const REPORT_TIMEOUT_MS = 15_000;

interface Bubble {
  id: string;
  role: 'user' | 'character' | 'error';
  text: string;
  at: number;
  voice?: boolean;
  /** Where the photo is: on the server, or on this phone while it's being sent. */
  photo?: string | null;
  cards?: ChatCard[];
}

/** Reporting a message: picked (long press) → confirm → sending → done, or failed. */
interface Report {
  id: Id<'companionMessages'>;
  step: 'picked' | 'confirm' | 'sending' | 'done' | 'failed';
}

/** A private chat with one crew member. Messages live on the server, so they're on every device. */
export const CompanionChatScreen = ({ navigation, route }: any) => {
  const character: CrewId = isCrewId(route?.params?.character) ? route.params.character : 'repai';
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // RepAI's orb only turns while this screen is in front.
  const focused = useIsFocused();
  const styles = createStyles(colors, insets.bottom);
  const tone = toneColors(colors, CREW_INFO[character].tone);
  const name = t(`crew.characters.${character}.name`);

  const [limit, setLimit] = useState(PAGE);
  const stored = useQuery(api.companions.messages, { character, limit });
  const home = useQuery(api.companions.home);
  const send = useAction(api.companionChat.send);
  const markRead = useMutation(api.companions.markRead);
  const clearThread = useMutation(api.companions.clearThread);
  const reportMessage = useMutation(api.companions.reportMessage);
  const { currentWorkout } = useWorkout();
  const { refreshSubscriptionState } = useSubscription();
  const { crewSettings, updateCrewSettings } = useNotifications();

  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<Bubble | null>(null);
  const [errors, setErrors] = useState<Bubble[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [report, setReport] = useState<Report | null>(null);

  const status = home?.characters.find(c => c.id === character)?.status;
  const available = status === undefined || status === 'active';

  // Read while open: on focus, and whenever a new message arrives.
  const lastAt = stored?.length ? stored[stored.length - 1].at : 0;
  useFocusEffect(useCallback(() => {
    markRead({ character }).catch(() => {});
  }, [character, markRead, lastAt]));

  const bubbles = useMemo<Bubble[]>(() => {
    const list: Bubble[] = (stored ?? []).map(m => ({
      id: m.id, role: m.role, text: m.text, at: m.at, voice: m.voice, photo: m.photo, cards: m.cards,
    }));
    // The sent message shows right away; hide the local copy once the server has it.
    if (pending && !list.some(m => m.role === 'user' && m.text === pending.text && !!m.photo === !!pending.photo && m.at >= pending.at - 10_000)) list.push(pending);
    list.push(...errors);
    return list.sort((a, b) => a.at - b.at);
  }, [stored, pending, errors]);

  // Newest first for the inverted list.
  const data = useMemo(() => [...bubbles].reverse(), [bubbles]);

  const errorText = useCallback((error: unknown): string => {
    if (error instanceof ConvexError) {
      const code = (error.data as any)?.code;
      if (code === 'AI_SUBSCRIPTION_REQUIRED') {
        refreshSubscriptionState();
        return t('aiChat.subscriptionRequired');
      }
      if (code === 'CREW_UNAVAILABLE') return t('crew.unavailable', { name });
    }
    return chatMediaError(error, t) ?? t('crew.error', { name });
  }, [name, refreshSubscriptionState, t]);

  /** Resolves to false when the server refused the message, so the composer keeps it. */
  const sendMessage = useCallback(async ({ text: raw, photo, voice }: OutgoingMessage): Promise<boolean> => {
    const text = raw.trim();
    if ((!text && !photo) || sending || !available) return false;
    const now = Date.now();
    setPending({ id: `pending-${now}`, role: 'user', text, at: now, voice, photo: photo?.uri });
    setSending(true);
    try {
      await send({
        character,
        text,
        ...(voice ? { voice } : {}),
        ...(photo ? { photo: photo.data } : {}),
        cards: true,
        language: i18n.language,
        ...(currentWorkout ? { activeWorkout: toCloudWorkout(currentWorkout) } : {}),
      });
      return true;
    } catch (e) {
      setErrors(prev => [...prev, { id: `error-${Date.now()}`, role: 'error', text: errorText(e), at: Date.now() }]);
      return !messageRefused(e);
    } finally {
      setPending(null);
      setSending(false);
    }
  }, [available, character, currentWorkout, errorText, i18n.language, send, sending]);

  const setActive = (active: boolean) => {
    setMenuOpen(false);
    updateCrewSettings({
      characters: { ...crewSettings.characters, [character]: { ...crewSettings.characters[character], active } },
    });
  };

  const sendReport = async () => {
    if (!report) return;
    const { id } = report;
    setReport({ id, step: 'sending' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        reportMessage({ messageId: id }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), REPORT_TIMEOUT_MS); }),
      ]);
      setReport({ id, step: 'done' });
    } catch {
      setReport({ id, step: 'failed' });
    } finally {
      clearTimeout(timer);
    }
  };

  const renderItem = ({ item, index }: { item: Bubble; index: number }) => {
    const older = data[index + 1];
    const separator = !older || differentDay(older.at, item.at);
    const isUser = item.role === 'user';
    const isError = item.role === 'error';
    // Only the crew's own messages can be reported.
    const pick = item.role === 'character'
      ? () => setReport({ id: item.id as Id<'companionMessages'>, step: 'picked' })
      : undefined;
    return (
      <View>
        {separator ? (
          <Typography variant="caption" color={colors.textMuted} align="center" style={styles.separator}>
            {dayLabel(item.at, i18n.language, t)}
          </Typography>
        ) : null}
        <View style={[styles.messageRow, isUser && styles.messageRowUser]}>
          {!isUser ? <CrewAvatar id={character} size={28} /> : null}
          <View style={styles.messageColumn}>
            <Pressable
              onLongPress={pick}
              disabled={!pick}
              accessibilityHint={pick ? t('crew.reportHint') : undefined}
              accessibilityActions={pick ? [{ name: 'longpress', label: t('crew.reportMessage') }] : undefined}
              onAccessibilityAction={pick}
              style={[
                styles.bubble,
                isUser
                  ? { backgroundColor: colors.primary, borderBottomRightRadius: 6 }
                  : isError
                    ? { backgroundColor: colors.errorSoft, borderColor: colors.error, borderWidth: 1, borderBottomLeftRadius: 6 }
                    : { backgroundColor: colors.surface, borderColor: tone.soft, borderWidth: 1, borderBottomLeftRadius: 6 },
              ]}
            >
              {item.photo ? <View style={styles.photo}><ChatPhotoView uri={item.photo} /></View> : null}
              {item.text ? (
                <Typography variant="body" color={isUser ? colors.onPrimary : colors.text} style={styles.bubbleText}>
                  {item.text}
                </Typography>
              ) : null}
              <View style={styles.meta}>
                {item.voice ? <Mic color={colors.onPrimary} size={11} accessibilityLabel={t('chatMedia.voiceMessage')} /> : null}
                <Typography variant="caption" color={isUser ? colors.onPrimary : colors.textMuted} style={styles.time}>
                  {chatTime(item.at, i18n.language)}
                </Typography>
              </View>
            </Pressable>
            {/* An older message's animation waits for a tap. */}
            {item.cards?.length ? <ChatCards cards={item.cards} width={cardWidth} live={index === 0 && focused} /> : null}
          </View>
        </View>
      </View>
    );
  };

  const suggestions = [1, 2, 3].map(n => t(`crew.characters.${character}.suggestion${n}`));
  const empty = stored !== undefined && bubbles.length === 0;
  // Beside the avatar, inside the list's padding.
  const cardWidth = Math.min(320, Math.round((width - 28) * 0.88) - 36);

  return (
    <ScreenLayout noPadding edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <IconButton icon={c => <BackArrow color={c} size={20} />} variant="ghost" onPress={() => navigation.goBack()} accessibilityLabel={t('common.goBack')} />
        <CrewAvatar id={character} size={40} online={available} paused={status === 'paused'} animate={focused} thinking={sending} />
        <View style={styles.headerTexts}>
          <Typography variant="h3" numberOfLines={1}>{name}</Typography>
          <Typography variant="caption" color={colors.textSecondary} numberOfLines={1}>
            {sending ? t('crew.typing') : t(`crew.characters.${character}.tagline`)}
          </Typography>
        </View>
        <IconButton icon={c => <MoreVertical color={c} size={20} />} variant="ghost" onPress={() => setMenuOpen(true)} accessibilityLabel={t('crew.menu')} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior="padding" keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
        {stored === undefined ? (
          <View style={styles.center}><ActivityIndicator color={tone.fg} /></View>
        ) : empty ? (
          <View style={styles.welcome}>
            <CrewAvatar id={character} size={76} animate={focused} />
            <Typography variant="h2" align="center" style={{ marginTop: 14 }}>{name}</Typography>
            <Typography variant="body" color={colors.textSecondary} align="center" style={{ marginTop: 6 }}>
              {t(`crew.characters.${character}.intro`)}
            </Typography>
            <View style={styles.suggestions}>
              {suggestions.map((s, i) => (
                <TouchableOpacity key={i} style={styles.suggestion} onPress={() => sendMessage({ text: s })} activeOpacity={0.7} disabled={!available || sending}>
                  <MessageCircle color={tone.fg} size={16} />
                  <Typography variant="bodySmall" style={{ flex: 1 }}>{s}</Typography>
                  <ForwardChevron color={colors.textMuted} size={16} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : (
          <FlatList
            inverted
            data={data}
            renderItem={renderItem}
            keyExtractor={item => item.id}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            onEndReachedThreshold={0.2}
            onEndReached={() => {
              if ((stored?.length ?? 0) >= limit) setLimit(l => l + PAGE);
            }}
            ListHeaderComponent={sending ? (
              <View style={styles.messageRow}>
                <CrewAvatar id={character} size={28} animate={focused} thinking />
                <View style={[styles.bubble, styles.typing, { backgroundColor: colors.surface, borderColor: tone.soft, borderWidth: 1 }]}>
                  <ActivityIndicator size="small" color={tone.fg} />
                  <Typography variant="caption" color={colors.textSecondary}>{t('crew.typing')}</Typography>
                </View>
              </View>
            ) : null}
          />
        )}

        {/* Paused: say so instead of the composer */}
        {!available ? (
          <View style={styles.pausedBar}>
            <Typography variant="bodySmall" color={colors.textSecondary} style={{ flex: 1 }}>
              {status === 'locked' ? t('crew.unavailable', { name }) : t('crew.pausedBanner', { name })}
            </Typography>
            {status === 'paused' ? <Button title={t('crew.resume')} size="small" onPress={() => setActive(true)} /> : null}
          </View>
        ) : (
          <ChatComposer
            style={styles.inputBar}
            placeholder={t('crew.placeholder', { name })}
            tone={tone}
            sending={sending}
            onSend={sendMessage}
          />
        )}
      </KeyboardAvoidingView>

      {/* Menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <TouchableWithoutFeedback onPress={() => setMenuOpen(false)}>
          <View style={styles.menuBackdrop}>
            <View style={styles.menu}>
              {character !== 'repai' ? (
                <MenuItem
                  icon={c => (status === 'paused' ? <PlayCircle color={c} size={18} /> : <PauseCircle color={c} size={18} />)}
                  label={status === 'paused' ? t('crew.resumeName', { name }) : t('crew.pauseName', { name })}
                  onPress={() => setActive(status === 'paused')}
                  colors={colors}
                />
              ) : null}
              <MenuItem
                icon={c => <Bell color={c} size={18} />}
                label={t('notifySettings.title')}
                onPress={() => { setMenuOpen(false); navigation.navigate('NotificationSettings'); }}
                colors={colors}
              />
              <MenuItem
                icon={c => <Trash2 color={c} size={18} />}
                label={t('crew.clearChat')}
                destructive
                onPress={() => { setMenuOpen(false); setConfirmClear(true); }}
                colors={colors}
              />
            </View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Long press on a crew message */}
      <Modal visible={report?.step === 'picked'} transparent animationType="fade" onRequestClose={() => setReport(null)}>
        <TouchableWithoutFeedback onPress={() => setReport(null)}>
          <View style={[styles.menuBackdrop, styles.messageMenuBackdrop]}>
            <View style={styles.menu}>
              <MenuItem
                icon={c => <Flag color={c} size={18} />}
                label={t('crew.reportMessage')}
                destructive
                onPress={() => setReport(r => (r ? { ...r, step: 'confirm' } : null))}
                colors={colors}
              />
            </View>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <ConfirmationModal
        visible={!!report && report.step !== 'picked'}
        title={report?.step === 'done' ? t('crew.reportThanksTitle') : t('crew.reportTitle')}
        message={t(report?.step === 'done' ? 'crew.reportThanksBody' : report?.step === 'failed' ? 'crew.reportFailed' : 'crew.reportBody')}
        confirmText={t(report?.step === 'done' ? 'common.ok' : report?.step === 'failed' ? 'crew.reportRetry' : 'crew.reportConfirm')}
        cancelText={t('common.cancel')}
        variant={report?.step === 'done' ? 'primary' : 'danger'}
        loading={report?.step === 'sending'}
        onCancel={report?.step === 'done' ? undefined : () => setReport(null)}
        onConfirm={() => (report?.step === 'done' ? setReport(null) : sendReport())}
      />

      <ConfirmationModal
        visible={confirmClear}
        title={t('crew.clearChatTitle', { name })}
        message={t('crew.clearChatMessage')}
        confirmText={t('crew.clearChat')}
        cancelText={t('common.cancel')}
        variant="danger"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false);
          setErrors([]);
          clearThread({ character }).catch(() => {});
        }}
      />
    </ScreenLayout>
  );
};

const MenuItem = ({ icon, label, onPress, destructive, colors }: {
  icon: (color: string) => React.ReactNode;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  colors: ThemeColors;
}) => (
  <TouchableOpacity style={menuStyles.item} onPress={onPress} activeOpacity={0.6} accessibilityRole="button">
    {icon(destructive ? colors.error : colors.textSecondary)}
    <Typography variant="body" color={destructive ? colors.error : colors.text}>{label}</Typography>
  </TouchableOpacity>
);

const menuStyles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
});

const createStyles = (colors: ThemeColors, bottomInset: number) => StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTexts: { flex: 1 },
  list: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  separator: {
    marginVertical: 8,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    maxWidth: '88%',
  },
  messageRowUser: {
    alignSelf: 'flex-end',
  },
  bubble: {
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 6,
    borderRadius: 20,
    maxWidth: '100%',
    flexShrink: 1,
  },
  bubbleText: { lineHeight: 22 },
  messageColumn: {
    flexShrink: 1,
    alignItems: 'flex-start',
    gap: 8,
  },
  photo: {
    marginHorizontal: -8,
    marginTop: -3,
    marginBottom: 6,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    marginTop: 2,
  },
  time: {
    fontSize: 10.5,
    opacity: 0.7,
  },
  typing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 9,
  },
  welcome: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  suggestions: {
    alignSelf: 'stretch',
    gap: 8,
    marginTop: 24,
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.m,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  pausedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginBottom: Math.max(14, bottomInset),
    marginTop: 8,
    padding: 12,
    borderRadius: borderRadius.m,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inputBar: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: Math.max(14, bottomInset),
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 70,
    paddingHorizontal: 12,
  },
  messageMenuBackdrop: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 0,
  },
  menu: {
    minWidth: 230,
    backgroundColor: colors.surfaceElevated,
    borderRadius: borderRadius.m,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
});
