import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Typography } from './Typography';
import { useSubscription } from '../context/SubscriptionContext';
import { borderRadius, ThemeColors } from '../theme/colors';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react-native';
import { ForwardChevron } from './DirectionalIcons';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';

/** Shown when someone paid for AI Coach but hasn't created an account yet. */
export const NeedsAccountBanner: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const navigation = useNavigation<any>();
  const { needsAccount } = useSubscription();

  if (!needsAccount) return null;

  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('AIOnboarding', { mode: 'signup' })}
      activeOpacity={0.8}
      style={styles.container}
    >
      <View style={styles.iconCircle}>
        <Sparkles color={colors.primary} size={16} />
      </View>

      <View style={styles.textContainer}>
        <Typography variant="bodySmall" bold color={colors.text}>
          {t('account.needsAccountTitle')}
        </Typography>
        <Typography variant="caption" color={colors.textSecondary} style={{ marginTop: 1 }}>
          {t('account.needsAccountHint')}
        </Typography>
      </View>

      <ForwardChevron color={colors.textMuted} size={18} />
    </TouchableOpacity>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: borderRadius.l,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  textContainer: {
    flex: 1,
  },
});
