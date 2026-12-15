import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../../context/ThemeContext';
import { ParticleOrb } from './ParticleOrb';

/**
 * The coach's turning orb at icon size: the app's sign for anything the AI does.
 * Takes the same `size` and `color` as the line icons next to it.
 */
export const OrbIcon: React.FC<{
  size?: number;
  /** One color for every dot, for filled buttons (the brand colors vanish there). Left out: sky → violet → amber. */
  color?: string;
  /** Turns faster while the coach is working. */
  thinking?: boolean;
  /** False stops it; it also rests while its screen is not in front. */
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ size = 18, color, thinking, active = true, style }) => {
  const { isDark } = useTheme();
  const focused = useIsFocused();
  // The sphere fills about 80% of its box, so it is drawn larger to match a line icon.
  const orb = Math.round(size * 1.3);
  const inset = (size - orb) / 2;
  return (
    <View style={[{ width: size, height: size }, style]} pointerEvents="none">
      <ParticleOrb
        size={orb}
        tint={color}
        active={active && focused}
        thinking={thinking}
        spin={4}
        halo={false}
        onLight={!isDark}
        style={{ position: 'absolute', left: inset, top: inset }}
      />
    </View>
  );
};
