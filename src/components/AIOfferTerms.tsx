import React from 'react';
import { Platform } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Typography } from './Typography';
import type { AIOffer } from '../services/billing';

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
