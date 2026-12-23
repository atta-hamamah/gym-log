import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useAction, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import { useTranslation } from 'react-i18next';
import { Bell, CalendarDays } from 'lucide-react-native';
import { OrbIcon } from '../components/premium/OrbIcon';
import { api } from '../../convex/_generated/api';
import { ScreenLayout } from '../components/ScreenLayout';
import { ScreenHeader } from '../components/ScreenHeader';
import { Typography } from '../components/Typography';
import { Button } from '../components/Button';
import { IconButton } from '../components/IconButton';
import { ListGroup } from '../components/ListRow';
import { CrewAvatar } from '../components/CrewAvatar';
import { usePlanNavigation } from '../components/PlanHomeCard';
import { GenerateWorkoutOptions, GenerateWorkoutSheet } from '../components/GenerateWorkoutSheet';
import { OrbLoaderModal } from '../components/premium/OrbLoader';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useNotifications } from '../context/NotificationsContext';
import { borderRadius, ThemeColors } from '../theme/colors';
import { toneColors } from '../theme/tones';
import { aiLimitMessage } from '../utils/aiErrors';
import { chatTime } from '../companions/format';
import { CREW_INFO, type CrewId } from '../companions/roster';
import { AIGeneratedWorkout } from '../types';

type Member = NonNullable<ReturnType<typeof useCrewHome>>['characters'][number];

const useCrewHome = () => useQuery(api.companions.home);

/**
 * The AI tab: the user's crew. Every character has their own chat; new ones
 * unlock with points earned by training. Also holds the coach's tools
 * (training plan, generate a workout).
 */
export const CrewScreen = ({ navigation }: any) => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const home = useCrewHome();
  // RepAI's orb only turns while this tab is in front.
  const focused = useIsFocused();
  const notifications = useNotifications();
  const openPlan = usePlanNavigation();
  const { refreshSubscriptionState } = useSubscription();

  const generateWorkoutAction = useAction(api.aiWorkout.generateWorkout);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = useCallback(async (options: GenerateWorkoutOptions) => {
    if (generating) return;
    setSheetVisible(false);
    setGenerating(true);
    setError(null);
    try {
      const result = await generateWorkoutAction({ ...options, language: i18n.language });
      navigation.navigate('AIWorkoutPreview', { workout: result as AIGeneratedWorkout, options });
    } catch (e) {
      if (e instanceof ConvexError && (e.data as any)?.code === 'AI_SUBSCRIPTION_REQUIRED') refreshSubscriptionState();
      setError(aiLimitMessage(e, t) ?? t('aiWorkout.errorMessage'));
    } finally {
      setGenerating(false);
    }
  }, [generating, generateWorkoutAction, i18n.language, navigation, refreshSubscriptionState, t]);

  const openChat = (id: CrewId) => navigation.navigate('CompanionChat', { character: id });

  const name = (id: CrewId) => t(`crew.characters.${id}.name`);

  const renderMember = (m: Member) => {
    const id = m.id as CrewId;
    const locked = m.status === 'locked';
    const paused = m.status === 'paused';
    const tone = toneColors(colors, CREW_INFO[id].tone);
    const toGo = Math.max(0, m.unlockAt - (home?.points ?? 0));
    const preview = locked
      ? t('crew.unlocksAt', { points: m.unlockAt, toGo })
      : paused
        ? t('crew.pausedRow')
        : m.last
          ? (m.last.role === 'user' ? t('crew.you') + ': ' : '') + (m.last.photo ? `📷 ${m.last.text || t('chatMedia.photo')}` : m.last.text).replace(/\s+/g, ' ')
          : t(`crew.characters.${id}.tagline`);
    return (
      <TouchableOpacity
        key={id}
        style={styles.row}
        activeOpacity={locked ? 1 : 0.6}
        onPress={locked ? undefined : paused ? () => navigation.navigate('NotificationSettings') : () => openChat(id)}
        disabled={locked}
        accessibilityRole="button"
        accessibilityLabel={name(id)}
      >
        <CrewAvatar id={id} size={50} locked={locked} paused={paused} online={!locked && !paused} animate={focused} />
        <View style={styles.rowTexts}>
          <View style={styles.rowTop}>
            <Typography variant="body" style={[styles.rowName, locked && { color: colors.textMuted }]} numberOfLines={1}>
              {name(id)}
            </Typography>
            {m.last && !locked ? (
              <Typography variant="caption" color={m.unread ? tone.fg : colors.textMuted}>
                {chatTime(m.last.at, i18n.language)}
              </Typography>
            ) : null}
          </View>
          <View style={styles.rowBottom}>
            <Typography
              variant="bodySmall"
              color={m.unread ? colors.text : colors.textSecondary}
              style={[{ flex: 1 }, m.unread ? styles.unreadText : null]}
              numberOfLines={locked ? 1 : 2}
            >
              {preview}
            </Typography>
            {m.unread > 0 ? (
              <View style={[styles.badge, { backgroundColor: tone.fill }]}>
                <Typography variant="caption" color={tone.onFill} style={styles.badgeText}>
                  {m.unread > 9 ? '9+' : m.unread}
                </Typography>
              </View>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const members = home?.characters ?? [];
  const active = members.filter(m => m.status === 'active');
  const locked = members.filter(m => m.status === 'locked');
  const paused = members.filter(m => m.status === 'paused');
  const next = home?.next ?? null;

  return (
    <ScreenLayout noPadding edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          title={t('crew.title')}
          subtitle={t('crew.subtitle')}
          right={
            <View style={styles.headerActions}>
              <IconButton
                icon={c => <CalendarDays color={c} size={18} />}
                variant="tonal"
                tone="secondary"
                size={38}
                square
                onPress={openPlan}
                accessibilityLabel={t('aiPlan.title')}
              />
              <IconButton
                icon={c => <Bell color={c} size={18} />}
                variant="tonal"
                tone="neutral"
                size={38}
                square
                onPress={() => navigation.navigate('NotificationSettings')}
                accessibilityLabel={t('notifySettings.title')}
              />
            </View>
          }
        />

        {/* Points and the next unlock */}
        <View style={styles.pointsCard}>
          <View style={styles.pointsTop}>
            <View style={styles.pointsLeft}>
              <View style={[styles.starBox, { backgroundColor: colors.accentSoft }]}>
                <OrbIcon size={24} />
              </View>
              <View>
                <Typography variant="h3">{t('crew.points', { count: home?.points ?? 0 })}</Typography>
                <Typography variant="caption" color={colors.textSecondary}>{t('crew.pointsHow')}</Typography>
              </View>
            </View>
            {next ? <CrewAvatar id={next.id as CrewId} size={36} locked /> : null}
          </View>
          {next ? (
            <>
              <View style={[styles.track, { backgroundColor: colors.surfaceLight }]}>
                <View style={[styles.fill, { width: `${Math.round(next.progress * 100)}%`, backgroundColor: colors.accent }]} />
              </View>
              <Typography variant="caption" color={colors.textSecondary}>
                {t('crew.nextUnlock', { name: name(next.id as CrewId), points: next.at, toGo: Math.max(0, next.at - (home?.points ?? 0)) })}
              </Typography>
            </>
          ) : home ? (
            <Typography variant="caption" color={colors.textSecondary}>{t('crew.allUnlocked')}</Typography>
          ) : null}
        </View>

        <Button
          title={t('aiWorkout.generateBtn')}
          variant="ai"
          loading={generating}
          disabled={generating}
          icon={<OrbIcon size={17} />}
          onPress={() => setSheetVisible(true)}
          style={styles.generate}
        />
        {error ? (
          <Typography variant="bodySmall" color={colors.error} style={styles.error}>{error}</Typography>
        ) : null}

        {!notifications.enabled && notifications.supported ? (
          <TouchableOpacity style={styles.hint} onPress={() => navigation.navigate('NotificationSettings')} activeOpacity={0.7}>
            <Bell color={colors.primary} size={16} />
            <Typography variant="bodySmall" color={colors.textSecondary} style={{ flex: 1 }}>
              {t('crew.notificationsOffHint')}
            </Typography>
          </TouchableOpacity>
        ) : null}

        {home === undefined ? null : (
          <>
            <ListGroup title={t('crew.chats')}>{active.map(renderMember)}</ListGroup>
            {locked.length ? <ListGroup title={t('crew.lockedTitle')} footer={t('crew.lockedFooter')}>{locked.map(renderMember)}</ListGroup> : null}
            {paused.length ? <ListGroup title={t('crew.pausedTitle')}>{paused.map(renderMember)}</ListGroup> : null}
          </>
        )}
      </ScrollView>

      <GenerateWorkoutSheet visible={sheetVisible} onCancel={() => setSheetVisible(false)} onGenerate={handleGenerate} />
      {/* While the workout is built, the coach's orb keeps turning into a dumbbell. */}
      <OrbLoaderModal visible={generating} target="dumbbell" title={t('aiWorkout.generating')} />
    </ScreenLayout>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  content: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  pointsCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: borderRadius.l,
    padding: 14,
    gap: 10,
    marginBottom: 12,
  },
  pointsTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pointsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  starBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
  generate: {
    marginBottom: 12,
  },
  error: {
    marginBottom: 12,
  },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: borderRadius.m,
    backgroundColor: colors.primarySoft,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowTexts: {
    flex: 1,
    gap: 2,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowName: {
    fontWeight: '700',
    flexShrink: 1,
  },
  rowBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unreadText: {
    fontWeight: '600',
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontWeight: '700',
    fontSize: 11,
  },
});
