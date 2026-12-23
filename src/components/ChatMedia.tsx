/** What a chat message can hold besides text: the user's photo, and the AI's animations and charts. */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ExerciseAnimation } from './ExerciseAnimation';
import { ProgressChart } from './ProgressChart';
import { Typography } from './Typography';
import { useTheme } from '../context/ThemeContext';
import { useUnits } from '../context/UnitsContext';
import { useWorkout } from '../context/WorkoutContext';
import { getAnimation } from '../animations';
import { getExerciseName } from '../constants/exercises';
import { borderRadius } from '../theme/colors';
import { exerciseProgress } from '../utils/exerciseProgress';
import { formatDate } from '../utils/dates';
import { getTracking } from '../utils/liveCoach';

export interface ChatCard {
  type: 'exercise' | 'chart';
  exerciseId: string;
  name: string;
}

/** A photo in the user's bubble. */
export const ChatPhotoView = ({ uri }: { uri: string }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Image
      source={{ uri }}
      style={[styles.photo, { backgroundColor: colors.surfaceLight }]}
      contentFit="cover"
      transition={150}
      accessibilityLabel={t('chatMedia.photo')}
    />
  );
};

/** The pictures under an AI message. Only the newest message's animations play by themselves (`live`); others play on tap. */
export const ChatCards = ({ cards, width, live }: { cards: ChatCard[]; width: number; live: boolean }) => (
  <>
    {cards.map(card => (card.type === 'chart'
      ? <ChartCard key={`chart-${card.exerciseId}`} card={card} width={width} />
      : <AnimationCard key={`show-${card.exerciseId}`} card={card} width={width} live={live} />))}
  </>
);

const AnimationCard = ({ card, width, live }: { card: ChatCard; width: number; live: boolean }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [toggled, setToggled] = useState(false);
  const playing = live !== toggled;
  const name = getExerciseName(card.exerciseId, t, card.name);
  if (!getAnimation(card.exerciseId)) return null;
  const size = Math.min(width, 240);
  return (
    <Pressable
      onPress={() => setToggled(v => !v)}
      style={[styles.card, { width: size, backgroundColor: colors.surfaceLight, borderColor: colors.border }]}
      accessibilityRole="button"
      accessibilityLabel={playing ? name : `${t('chatMedia.play')}: ${name}`}
    >
      <ExerciseAnimation exerciseId={card.exerciseId} size={size - 2} thumbnail={!playing} />
      <Typography variant="caption" bold align="center" numberOfLines={2} style={styles.cardTitle}>{name}</Typography>
    </Pressable>
  );
};

const ChartCard = ({ card, width }: { card: ChatCard; width: number }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { workouts, exercises } = useWorkout();
  const { displayWeight, weightUnit } = useUnits();
  const tracking = getTracking(card.exerciseId, exercises);
  const data = useMemo(
    () => exerciseProgress(workouts, card.exerciseId, tracking).map(p => ({
      label: formatDate(p.at, 'MM/dd'),
      value: tracking === 'weight_reps' ? Math.round(displayWeight(p.value) * 2) / 2 : p.value,
    })),
    [workouts, card.exerciseId, tracking, displayWeight],
  );
  // The workouts may not be on this phone.
  if (data.length < 2) return null;
  const metric = {
    weight_reps: t('chatMedia.chartWeight', { unit: weightUnit }),
    reps: t('chatMedia.chartReps'),
    time: t('chatMedia.chartTime'),
    cardio: t('chatMedia.chartDistance'),
  }[tracking];
  return (
    <View style={{ width, gap: 6 }}>
      <View style={styles.chartTexts}>
        <Typography variant="caption" bold numberOfLines={2}>{getExerciseName(card.exerciseId, t, card.name)}</Typography>
        <Typography variant="caption" color={colors.textSecondary}>{metric}</Typography>
      </View>
      <ProgressChart data={data} width={width} height={170} />
    </View>
  );
};

const styles = StyleSheet.create({
  photo: { width: 200, height: 200, borderRadius: 14 },
  card: { borderRadius: borderRadius.l, borderWidth: 1, overflow: 'hidden' },
  cardTitle: { paddingHorizontal: 10, paddingBottom: 10 },
  chartTexts: { paddingHorizontal: 4 },
});
