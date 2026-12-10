import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { ParticleOrb } from './ParticleOrb';
import { OrbShape } from './orbShapes';
import { Typography } from '../Typography';
import { useTheme } from '../../context/ThemeContext';
import { borderRadius } from '../../theme/colors';

/**
 * The orb while the AI works: it gathers into the sphere, then keeps morphing between the
 * sphere and what is being built (a dumbbell for a workout, a bar chart for a plan).
 */
export const CyclingOrb: React.FC<{ size: number; target: OrbShape; active?: boolean }> = ({ size, target, active = true }) => {
  const { isDark } = useTheme();
  const [shape, setShape] = useState<OrbShape>('sphere');
  useEffect(() => {
    if (!active) return;
    // A morph takes 1.7 s; each shape then holds long enough to be read.
    let showTarget = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = (delay: number) => {
      timer = setTimeout(() => {
        showTarget = !showTarget;
        setShape(showTarget ? target : 'sphere');
        next(showTarget ? 3900 : 2900);
      }, delay);
    };
    next(2000);
    return () => clearTimeout(timer);
  }, [target, active]);
  return <ParticleOrb size={size} shape={shape} from="scatter" thinking active={active} onLight={!isDark} bleed={Math.round(size * 0.2)} />;
};

/** A centered card with the cycling orb, shown while the AI builds something. */
export const OrbLoaderModal: React.FC<{
  visible: boolean;
  title: string;
  subtitle?: string;
  target: OrbShape;
}> = ({ visible, title, subtitle, target }) => {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {visible && <CyclingOrb size={168} target={target} />}
          <Typography variant="h3" align="center" style={{ marginTop: 4 }}>
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="bodySmall" color={colors.textSecondary} align="center" style={{ marginTop: 6, minHeight: 36 }}>
              {subtitle}
            </Typography>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', paddingHorizontal: 32 },
  card: {
    alignItems: 'center',
    paddingHorizontal: 26,
    paddingTop: 14,
    paddingBottom: 24,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
  },
});
