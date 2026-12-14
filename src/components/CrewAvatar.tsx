import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { toneColors } from '../theme/tones';
import { ParticleOrb } from './premium/ParticleOrb';
import { CREW_INFO, type CrewId } from '../companions/roster';

interface CrewAvatarProps {
    id: CrewId;
    size?: number;
    /** Not unlocked yet: a grey silhouette with a lock. */
    locked?: boolean;
    /** Paused by the user: faded. */
    paused?: boolean;
    /** Green "online" dot. */
    online?: boolean;
    /** RepAI's orb turns (only while its screen is in front). */
    animate?: boolean;
    /** RepAI's orb ripples faster while it answers. */
    thinking?: boolean;
    style?: StyleProp<ViewStyle>;
}

/** A crew member's avatar: their emoji on their color. RepAI, the coach, is the app's particle orb. */
export const CrewAvatar: React.FC<CrewAvatarProps> = ({ id, size = 48, locked, paused, online, animate = false, thinking, style }) => {
    const { colors, isDark } = useTheme();
    const tone = toneColors(colors, CREW_INFO[id].tone);
    const dot = Math.max(10, Math.round(size * 0.24));
    const orb = id === 'repai' && !locked;
    return (
        <View style={[{ width: size, height: size }, style]}>
            {orb ? (
                <View style={{ opacity: paused ? 0.45 : 1 }}>
                    <ParticleOrb size={size} halo={false} active={animate} thinking={thinking} onLight={!isDark} density={1.2} />
                </View>
            ) : (
                <View
                    style={[
                        styles.circle,
                        {
                            width: size,
                            height: size,
                            borderRadius: size / 2,
                            backgroundColor: locked ? colors.surfaceLight : tone.soft,
                            borderColor: locked ? colors.border : tone.fg,
                            opacity: paused ? 0.45 : 1,
                        },
                    ]}
                >
                    {locked ? (
                        <Lock color={colors.textMuted} size={Math.round(size * 0.38)} />
                    ) : (
                        <Text style={{ fontSize: Math.round(size * 0.46) }} allowFontScaling={false}>
                            {CREW_INFO[id].emoji}
                        </Text>
                    )}
                </View>
            )}
            {online && !locked && !paused ? (
                <View
                    style={[
                        styles.dot,
                        { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: colors.success, borderColor: colors.background },
                    ]}
                />
            ) : null}
        </View>
    );
};

const styles = StyleSheet.create({
    circle: {
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
    },
    dot: {
        position: 'absolute',
        right: 0,
        bottom: 0,
        borderWidth: 2,
    },
});
