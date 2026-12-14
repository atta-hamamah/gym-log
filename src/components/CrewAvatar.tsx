import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { toneColors } from '../theme/tones';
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
    style?: StyleProp<ViewStyle>;
}

/** A crew member's avatar: their emoji on their color. */
export const CrewAvatar: React.FC<CrewAvatarProps> = ({ id, size = 48, locked, paused, online, style }) => {
    const { colors } = useTheme();
    const tone = toneColors(colors, CREW_INFO[id].tone);
    const dot = Math.max(10, Math.round(size * 0.24));
    return (
        <View style={[{ width: size, height: size }, style]}>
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
