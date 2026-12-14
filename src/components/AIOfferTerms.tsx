import React from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Typography } from './Typography';
import { useTheme } from '../context/ThemeContext';
import type { AIOffer, AIOffers, AIPlan } from '../services/billing';

const storeName = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

/** "$7.99/month", or the bare price when the period is unusual. */
export function priceWithPeriod(offer: AIOffer, t: TFunction): string {
  if (offer.period === 'month') return t('aiGate.perMonth', { price: offer.price });
  if (offer.period === 'year') return t('aiGate.perYear', { price: offer.price });
  return offer.price;
}

/** Subscribe button label: the free trial when this account can still get it. */
export function subscribeLabel(offer: AIOffer | null, fallback: string, t: TFunction): string {
  return offer?.trialDays ? t('aiGate.startTrial', { days: offer.trialDays }) : fallback;
}

/** How much cheaper a year is on the yearly plan than on the monthly plan, in whole percent. */
export function yearlySavingsPercent(offers: AIOffers | null): number | null {
  const monthly = offers?.monthly;
  const annual = offers?.annual;
  if (!monthly || !annual || monthly.period !== 'month' || monthly.amount <= 0) return null;
  const percent = Math.round((1 - annual.amount / (monthly.amount * 12)) * 100);
  return percent > 0 ? percent : null;
}

/**
 * The price, trial length and renewal terms, shown right under every AI
 * subscribe button so nobody is surprised by the first charge.
 */
export const AIOfferTerms: React.FC<{ offer: AIOffer | null; color: string; align?: 'center' | 'left' }> = ({
  offer,
  color,
  align = 'center',
}) => {
  const { t } = useTranslation();
  const text = !offer
    ? t('aiGate.cancelAnytime')
    : offer.trialDays
      ? t('aiGate.trialTerms', { days: offer.trialDays, price: priceWithPeriod(offer, t), store: storeName })
      : t('aiGate.priceTerms', { price: priceWithPeriod(offer, t), store: storeName });
  return (
    <Typography variant="caption" color={color} align={align}>
      {text}
    </Typography>
  );
};

/**
 * Yearly / monthly choice above the subscribe button. Renders nothing unless
 * the store sells both plans.
 */
export const AIPlanPicker: React.FC<{
  offers: AIOffers | null;
  plan: AIPlan;
  onChange: (plan: AIPlan) => void;
  disabled?: boolean;
}> = ({ offers, plan, onChange, disabled }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!offers?.monthly || !offers.annual) return null;

  const savings = yearlySavingsPercent(offers);
  const rows: { key: AIPlan; offer: AIOffer; title: string; detail: string }[] = [
    {
      key: 'annual',
      offer: offers.annual,
      title: t('aiGate.planYearly'),
      detail: offers.annual.pricePerMonth
        ? t('aiGate.billedYearly', { price: offers.annual.pricePerMonth })
        : t('aiGate.billedYearlyShort'),
    },
    { key: 'monthly', offer: offers.monthly, title: t('aiGate.planMonthly'), detail: t('aiGate.billedMonthly') },
  ];

  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {rows.map(row => {
        const selected = row.key === plan;
        return (
          <TouchableOpacity
            key={row.key}
            onPress={() => onChange(row.key)}
            disabled={disabled}
            activeOpacity={0.8}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, disabled }}
            style={[
              styles.row,
              {
                borderColor: selected ? colors.primary : colors.border,
                backgroundColor: selected ? colors.primarySoft : 'transparent',
              },
            ]}
          >
            <View style={[styles.radio, { borderColor: selected ? colors.primary : colors.textMuted }]}>
              {selected && <View style={[styles.radioDot, { backgroundColor: colors.primary }]} />}
            </View>
            <View style={styles.text}>
              <View style={styles.titleLine}>
                <Typography variant="body" style={styles.title}>
                  {row.title}
                </Typography>
                {row.key === 'annual' && savings !== null && (
                  <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                    <Typography variant="caption" color={colors.onPrimary} style={styles.badgeText}>
                      {t('aiGate.savePercent', { percent: savings })}
                    </Typography>
                  </View>
                )}
              </View>
              <Typography variant="caption" color={colors.textMuted}>
                {row.detail}
              </Typography>
            </View>
            <Typography variant="body" style={styles.price}>
              {priceWithPeriod(row.offer, t)}
            </Typography>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  list: { width: '100%', gap: 10, marginBottom: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  text: { flex: 1, marginHorizontal: 12 },
  titleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  title: { fontWeight: '700' },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontWeight: '700' },
  price: { fontWeight: '700' },
});
