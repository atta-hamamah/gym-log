import React from 'react';
import { ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { useConvexAuth, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { AlarmClock, Bell, BellOff, BellRing, Dumbbell, MessageCircle, Minus, Moon, Plus, Send, Timer } from 'lucide-react-native';
import { api } from '../../convex/_generated/api';
import { ScreenLayout } from '../components/ScreenLayout';
import { Typography } from '../components/Typography';
import { IconButton } from '../components/IconButton';
import { ListGroup, ListRow } from '../components/ListRow';
import { SegmentedControl } from '../components/SegmentedControl';
import { Chip } from '../components/Chip';
import { CrewAvatar } from '../components/CrewAvatar';
import { OrbIcon } from '../components/premium/OrbIcon';
import { BackArrow } from '../components/DirectionalIcons';
import { useTheme } from '../context/ThemeContext';
import { useNotifications } from '../context/NotificationsContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useAlarmOnTime } from '../hooks/useAlarmOnTime';
import { openExactAlarmSettings } from '../../modules/rest-timer-notification';
import { ThemeColors } from '../theme/colors';
import { CHAT_LEVELS, CREW, CREW_INFO, availableCrew, workoutCoachFor, type ChatLevel, type CrewId } from '../companions/roster';
import { COACHES } from '../notifications/nudges';

const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;
const wrapHour = (h: number) => ((h % 24) + 24) % 24;

/**
 * Notifications & Crew: every kind of notification the app sends, and every
 * crew member, in one place. The master switch turns everything off at once.
 */
export const NotificationSettingsScreen = ({ navigation }: any) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const n = useNotifications();
  const s = n.crewSettings;
  const alarmOnTime = useAlarmOnTime();
  const { isAISubscriber } = useSubscription();
  const { isAuthenticated } = useConvexAuth();
  const home = useQuery(api.companions.home, isAISubscriber && isAuthenticated ? {} : 'skip');
  const crewMode = isAISubscriber && !!home;
  const on = s.master;

  const toggle = (value: boolean, onChange: (v: boolean) => void, disabled?: boolean) => (
    <Switch
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ false: colors.border, true: colors.primary }}
      thumbColor={colors.onPrimary}
    />
  );

  const statusOf = (id: CrewId) => home?.characters.find(c => c.id === id)?.status ?? 'locked';
  // Who may send reminders: the unlocked, active crew; without the crew, the three template coaches.
  const senders: CrewId[] = crewMode
    ? CREW.filter(id => statusOf(id) === 'active')
    : (COACHES as readonly CrewId[]).slice();

  // Who can coach a workout: everyone unlocked and not paused.
  const unlocked = home?.unlocked ?? [];
  const coaches = availableCrew(s, unlocked);

  const setCharacter = (id: CrewId, patch: Partial<{ active: boolean; canMessage: boolean }>) =>
    n.updateCrewSettings({ characters: { ...s.characters, [id]: { ...s.characters[id], ...patch } } });

  const stepper = (label: string, value: number, onChange: (h: number) => void) => (
    <View style={styles.stepper}>
      <Typography variant="caption" color={colors.textSecondary}>{label}</Typography>
      <View style={styles.stepperRow}>
        <IconButton icon={c => <Minus color={c} size={16} />} size={32} onPress={() => onChange(wrapHour(value - 1))} accessibilityLabel={`${label} −1`} />
        <Typography variant="body" style={styles.hour}>{hourLabel(value)}</Typography>
        <IconButton icon={c => <Plus color={c} size={16} />} size={32} onPress={() => onChange(wrapHour(value + 1))} accessibilityLabel={`${label} +1`} />
      </View>
    </View>
  );

  return (
    <ScreenLayout noPadding edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <IconButton icon={c => <BackArrow color={c} size={20} />} variant="ghost" onPress={() => navigation.goBack()} accessibilityLabel={t('common.goBack')} />
        <Typography variant="h3" style={{ flex: 1 }} numberOfLines={1}>{t('notifySettings.title')}</Typography>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Master */}
        <ListGroup footer={n.blocked ? t('settings.notificationsBlocked') : t('notifySettings.masterFooter')}>
          <ListRow
            icon={c => (on ? <BellRing color={c} size={18} /> : <BellOff color={c} size={18} />)}
            iconTone={on ? 'primary' : 'neutral'}
            title={t('notifySettings.master')}
            subtitle={on ? t('notifySettings.masterOn') : t('notifySettings.masterOff')}
            right={toggle(n.enabled, n.setEnabled)}
          />
        </ListGroup>

        {on ? (
          <>
            {/* During workouts */}
            <ListGroup title={t('notifySettings.duringWorkouts')}>
              <ListRow
                icon={c => <Timer color={c} size={18} />}
                iconTone="warning"
                title={t('notifySettings.restAlarm')}
                subtitle={t('notifySettings.restAlarmDesc')}
                right={toggle(s.restAlarm, v => n.updateCrewSettings({ restAlarm: v }))}
              />
              {/* Android only: "Alarms & reminders" is off for the app, so the alarm may ring late. */}
              {s.restAlarm && !alarmOnTime ? (
                <ListRow
                  icon={c => <AlarmClock color={c} size={18} />}
                  iconTone="warning"
                  title={t('notifySettings.exactAlarm')}
                  subtitle={t('notifySettings.exactAlarmDesc')}
                  onPress={openExactAlarmSettings}
                />
              ) : null}
            </ListGroup>

            {/* Training reminders */}
            <ListGroup title={t('notifySettings.reminders')}>
              <ListRow
                icon={c => <Dumbbell color={c} size={18} />}
                iconTone="secondary"
                title={t('notifySettings.remindersToggle')}
                subtitle={n.aiNudges ? t('settings.coachNudgesAI') : t('settings.coachNudgesDesc')}
                right={toggle(s.reminders, v => n.updateCrewSettings({ reminders: v }))}
              />
              {s.reminders ? (
                <View style={styles.block}>
                  <Typography variant="caption" color={colors.textSecondary}>{t('notifySettings.remindersFrom')}</Typography>
                  <View style={styles.chips}>
                    <Chip
                      label={t('notifySettings.anyone')}
                      selected={s.reminderFrom === 'any'}
                      onPress={() => n.updateCrewSettings({ reminderFrom: 'any' })}
                      size="small"
                    />
                    {senders.map(id => (
                      <Chip
                        key={id}
                        label={id === 'repai' ? t('crew.characters.repai.name') : `${CREW_INFO[id].emoji} ${t(`crew.characters.${id}.name`)}`}
                        icon={id === 'repai' ? <OrbIcon size={15} /> : undefined}
                        selected={s.reminderFrom === id}
                        onPress={() => n.updateCrewSettings({ reminderFrom: id })}
                        tone={CREW_INFO[id].tone}
                        size="small"
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </ListGroup>

            {/* Messages from the crew */}
            {crewMode ? (
              <ListGroup title={t('notifySettings.crewMessages')} footer={t('notifySettings.crewMessagesFooter')}>
                <ListRow
                  icon={c => <MessageCircle color={c} size={18} />}
                  iconTone="success"
                  title={t('notifySettings.crewMessagesToggle')}
                  subtitle={t('notifySettings.crewMessagesDesc')}
                  right={toggle(s.messages, v => n.updateCrewSettings({ messages: v }))}
                />
                {s.messages ? (
                  <View style={styles.block}>
                    <Typography variant="caption" color={colors.textSecondary}>{t('notifySettings.howChatty')}</Typography>
                    <SegmentedControl<ChatLevel>
                      options={CHAT_LEVELS.map(level => ({ value: level, label: t(`notifySettings.level.${level}`) }))}
                      value={s.level}
                      onChange={level => n.updateCrewSettings({ level })}
                    />
                    <Typography variant="caption" color={colors.textMuted}>{t(`notifySettings.levelDesc.${s.level}`)}</Typography>
                  </View>
                ) : null}
                {s.messages ? (
                  <View style={styles.block}>
                    <View style={styles.quietTitle}>
                      <Moon color={colors.textSecondary} size={16} />
                      <Typography variant="caption" color={colors.textSecondary}>{t('notifySettings.quietHours')}</Typography>
                    </View>
                    <View style={styles.steppers}>
                      {stepper(t('notifySettings.from'), s.quietStart, h => n.updateCrewSettings({ quietStart: h }))}
                      {stepper(t('notifySettings.to'), s.quietEnd, h => n.updateCrewSettings({ quietEnd: h }))}
                    </View>
                  </View>
                ) : null}
              </ListGroup>
            ) : null}
          </>
        ) : null}

        {/* Who coaches on the workout screen (src/components/LiveCoach.tsx) */}
        {crewMode ? (
          <ListGroup title={t('notifySettings.workoutCoach')} footer={t('notifySettings.workoutCoachFooter')}>
            <View style={styles.block}>
              <Typography variant="caption" color={colors.textSecondary}>
                {t(s.workoutCoach === 'random' ? 'notifySettings.workoutCoachRandom' : 'notifySettings.workoutCoachDesc')}
              </Typography>
              <View style={styles.chips}>
                {coaches.map(id => (
                  <Chip
                    key={id}
                    label={id === 'repai' ? t('crew.characters.repai.name') : `${CREW_INFO[id].emoji} ${t(`crew.characters.${id}.name`)}`}
                    icon={id === 'repai' ? <OrbIcon size={15} /> : undefined}
                    selected={s.workoutCoach !== 'random' && workoutCoachFor(s, unlocked, '') === id}
                    onPress={() => n.updateCrewSettings({ workoutCoach: id })}
                    tone={CREW_INFO[id].tone}
                    size="small"
                  />
                ))}
                {coaches.length > 1 ? (
                  <Chip
                    label={`🎲 ${t('notifySettings.random')}`}
                    selected={s.workoutCoach === 'random'}
                    onPress={() => n.updateCrewSettings({ workoutCoach: 'random' })}
                    size="small"
                  />
                ) : null}
              </View>
            </View>
          </ListGroup>
        ) : null}

        {/* The crew */}
        {crewMode ? (
          <ListGroup title={t('notifySettings.yourCrew')} footer={t('notifySettings.yourCrewFooter')}>
            {CREW.map(id => {
              const status = statusOf(id);
              const locked = status === 'locked';
              const c = s.characters[id];
              return (
                <View key={id} style={styles.crewRow}>
                  <CrewAvatar id={id} size={40} locked={locked} paused={!locked && !c.active} />
                  <View style={{ flex: 1 }}>
                    <Typography variant="body" style={styles.crewName} numberOfLines={1}>{t(`crew.characters.${id}.name`)}</Typography>
                    <Typography variant="caption" color={colors.textSecondary} numberOfLines={1}>
                      {locked
                        ? t('crew.unlocksAt', { points: CREW_INFO[id].unlockAt, toGo: Math.max(0, CREW_INFO[id].unlockAt - (home?.points ?? 0)) })
                        : !c.active
                          ? t('crew.pausedRow')
                          : c.canMessage
                            ? t('notifySettings.canMessage')
                            : t('notifySettings.chatOnly')}
                    </Typography>
                  </View>
                  {!locked ? (
                    <>
                      <TouchableOpacity
                        onPress={() => setCharacter(id, { canMessage: !c.canMessage })}
                        disabled={!c.active || !on}
                        style={[styles.bellButton, { opacity: c.active && on ? 1 : 0.35 }]}
                        accessibilityRole="switch"
                        accessibilityState={{ checked: c.canMessage }}
                        accessibilityLabel={t('notifySettings.canMessageLabel', { name: t(`crew.characters.${id}.name`) })}
                      >
                        {c.canMessage ? <Bell color={colors.primary} size={20} /> : <BellOff color={colors.textMuted} size={20} />}
                      </TouchableOpacity>
                      {id !== 'repai' ? toggle(c.active, v => setCharacter(id, { active: v })) : <View style={styles.switchSpacer} />}
                    </>
                  ) : null}
                </View>
              );
            })}
          </ListGroup>
        ) : null}

        {on && n.supported ? (
          <ListGroup>
            <ListRow
              icon={c => <Send color={c} size={18} />}
              title={t('settings.nudgePreview')}
              onPress={n.sendPreview}
            />
          </ListGroup>
        ) : null}
      </ScrollView>
    </ScreenLayout>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 10,
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  block: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quietTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  steppers: {
    flexDirection: 'row',
    gap: 12,
  },
  stepper: {
    flex: 1,
    gap: 6,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceLight,
    borderRadius: 12,
    padding: 4,
  },
  hour: {
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  crewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  crewName: {
    fontWeight: '700',
  },
  bellButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchSpacer: {
    width: 51,
  },
});
