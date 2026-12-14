import React, { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, TextInput, TouchableOpacity, TouchableWithoutFeedback, View } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Clock, Minus, Plus } from 'lucide-react-native';
import { Typography } from './Typography';
import { Button } from './Button';
import { Chip } from './Chip';
import { IconButton } from './IconButton';
import { SegmentedControl } from './SegmentedControl';
import { useTheme } from '../context/ThemeContext';
import { MAX_MANUAL_DURATION_MIN } from '../context/WorkoutContext';
import { borderRadius, ThemeColors } from '../theme/colors';

interface WorkoutTimeSheetProps {
    visible: boolean;
    startTime: number;
    /** Set by hand; undefined = the live timer runs. */
    durationMin?: number;
    onSave: (startTime: number, durationMin?: number) => void;
    onClose: () => void;
}

const QUICK_DURATIONS = [30, 45, 60, 90];

/**
 * When the workout started and how long it took. For logging a workout after
 * the fact: pick the day and start time, set the duration, then finish.
 */
export const WorkoutTimeSheet: React.FC<WorkoutTimeSheetProps> = ({ visible, startTime, durationMin, onSave, onClose }) => {
    const { t, i18n } = useTranslation();
    const { colors, isDark } = useTheme();
    const styles = createStyles(colors);

    const [start, setStart] = useState(new Date(startTime));
    const [mode, setMode] = useState<'live' | 'fixed'>(durationMin ? 'fixed' : 'live');
    const [minutes, setMinutes] = useState(String(durationMin ?? 60));
    const [picker, setPicker] = useState<'date' | 'time' | null>(null);

    // Fresh values each time the sheet opens.
    useEffect(() => {
        if (!visible) return;
        setStart(new Date(startTime));
        setMode(durationMin ? 'fixed' : 'live');
        setMinutes(String(durationMin ?? Math.min(MAX_MANUAL_DURATION_MIN, Math.max(1, Math.round((Date.now() - startTime) / 60000)))));
        setPicker(null);
    }, [visible, startTime, durationMin]);

    const duration = Math.round(Number(minutes));
    const validDuration = Number.isFinite(duration) && duration >= 1 && duration <= MAX_MANUAL_DURATION_MIN;
    const now = Date.now();
    const error = start.getTime() > now + 60_000
        ? t('workoutTime.futureStart')
        : mode === 'fixed' && !validDuration
            ? t('workoutTime.invalidDuration', { max: MAX_MANUAL_DURATION_MIN })
            : mode === 'fixed' && start.getTime() + duration * 60_000 > now + 60_000
                ? t('workoutTime.futureEnd')
                : null;

    const onPicked = (event: DateTimePickerEvent, date?: Date) => {
        const which = picker;
        if (Platform.OS === 'android') setPicker(null);
        if (event.type === 'dismissed' || !date) return;
        const next = new Date(start);
        if (which === 'date') next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
        else next.setHours(date.getHours(), date.getMinutes(), 0, 0);
        setStart(next);
    };

    const step = (delta: number) => {
        const base = validDuration ? duration : 60;
        setMinutes(String(Math.max(1, Math.min(MAX_MANUAL_DURATION_MIN, base + delta))));
    };

    const dateLabel = (() => {
        const d = start;
        const today = new Date();
        const yesterday = new Date(Date.now() - 86_400_000);
        if (d.toDateString() === today.toDateString()) return t('crew.today');
        if (d.toDateString() === yesterday.toDateString()) return t('crew.yesterday');
        try {
            return d.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });
        } catch {
            return d.toDateString();
        }
    })();
    const timeLabel = (() => {
        try {
            return start.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
        } catch {
            return `${start.getHours()}:${String(start.getMinutes()).padStart(2, '0')}`;
        }
    })();

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
            <TouchableWithoutFeedback onPress={onClose}>
                <View style={styles.backdrop} />
            </TouchableWithoutFeedback>
            <View style={styles.sheet}>
                <View style={styles.handle} />
                <Typography variant="h3">{t('workoutTime.title')}</Typography>
                <Typography variant="bodySmall" color={colors.textSecondary} style={{ marginTop: 4 }}>
                    {t('workoutTime.subtitle')}
                </Typography>

                {/* When it started */}
                <View style={styles.row}>
                    <TouchableOpacity style={styles.field} onPress={() => setPicker('date')} activeOpacity={0.7}>
                        <CalendarDays color={colors.primary} size={18} />
                        <View>
                            <Typography variant="caption" color={colors.textSecondary}>{t('workoutTime.date')}</Typography>
                            <Typography variant="body" bold>{dateLabel}</Typography>
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.field} onPress={() => setPicker('time')} activeOpacity={0.7}>
                        <Clock color={colors.primary} size={18} />
                        <View>
                            <Typography variant="caption" color={colors.textSecondary}>{t('workoutTime.startTime')}</Typography>
                            <Typography variant="body" bold>{timeLabel}</Typography>
                        </View>
                    </TouchableOpacity>
                </View>

                {picker ? (
                    <View>
                        <DateTimePicker
                            value={start}
                            mode={picker}
                            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                            onChange={onPicked}
                            maximumDate={picker === 'date' ? new Date() : undefined}
                            themeVariant={isDark ? 'dark' : 'light'}
                        />
                        {Platform.OS === 'ios' ? (
                            <Button title={t('common.done', 'Done')} variant="ghost" size="small" onPress={() => setPicker(null)} />
                        ) : null}
                    </View>
                ) : null}

                {/* How long it took */}
                <Typography variant="caption" color={colors.textSecondary} style={styles.sectionLabel}>
                    {t('workoutTime.duration')}
                </Typography>
                <SegmentedControl<'live' | 'fixed'>
                    options={[
                        { value: 'live', label: t('workoutTime.live') },
                        { value: 'fixed', label: t('workoutTime.fixed') },
                    ]}
                    value={mode}
                    onChange={setMode}
                />
                {mode === 'live' ? (
                    <Typography variant="caption" color={colors.textMuted} style={{ marginTop: 8 }}>
                        {t('workoutTime.liveHint')}
                    </Typography>
                ) : (
                    <>
                        <View style={styles.durationRow}>
                            <IconButton icon={c => <Minus color={c} size={18} />} onPress={() => step(-5)} accessibilityLabel="-5" />
                            <View style={styles.durationBox}>
                                <TextInput
                                    style={styles.durationInput}
                                    value={minutes}
                                    onChangeText={v => setMinutes(v.replace(/[^0-9]/g, '').slice(0, 3))}
                                    keyboardType="number-pad"
                                    selectTextOnFocus
                                    maxLength={3}
                                />
                                <Typography variant="bodySmall" color={colors.textSecondary}>{t('workoutTime.minutes')}</Typography>
                            </View>
                            <IconButton icon={c => <Plus color={c} size={18} />} onPress={() => step(5)} accessibilityLabel="+5" />
                        </View>
                        <View style={styles.chips}>
                            {QUICK_DURATIONS.map(m => (
                                <Chip key={m} label={`${m} ${t('workoutTime.minShort')}`} size="small" selected={duration === m} onPress={() => setMinutes(String(m))} />
                            ))}
                        </View>
                    </>
                )}

                {error ? (
                    <Typography variant="bodySmall" color={colors.error} style={{ marginTop: 12 }}>{error}</Typography>
                ) : null}

                <View style={styles.actions}>
                    <Button title={t('common.cancel')} variant="outline" onPress={onClose} style={{ flex: 1 }} />
                    <Button
                        title={t('workoutTime.save')}
                        onPress={() => onSave(start.getTime(), mode === 'fixed' ? duration : undefined)}
                        disabled={!!error}
                        style={{ flex: 1 }}
                    />
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: colors.overlay,
    },
    sheet: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: borderRadius.xl,
        borderTopRightRadius: borderRadius.xl,
        paddingHorizontal: 20,
        paddingTop: 10,
        paddingBottom: 32,
    },
    handle: {
        alignSelf: 'center',
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: colors.border,
        marginBottom: 14,
    },
    row: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 18,
    },
    field: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 12,
        borderRadius: borderRadius.m,
        backgroundColor: colors.surfaceLight,
    },
    sectionLabel: {
        marginTop: 18,
        marginBottom: 8,
    },
    durationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        marginTop: 14,
    },
    durationBox: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: 6,
    },
    durationInput: {
        minWidth: 64,
        textAlign: 'center',
        fontSize: 28,
        fontWeight: '700',
        color: colors.text,
        paddingVertical: 4,
        borderBottomWidth: 2,
        borderBottomColor: colors.primary,
    },
    chips: {
        flexDirection: 'row',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 12,
    },
    actions: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 22,
    },
});
