import { useEffect, useState } from 'react';
import { getAIOffers, type AIOffer, type AIOffers, type AIPlan } from '../services/billing';

export interface AIPlans {
  /** Both plans from the store, or null until known / when the store can't be reached. */
  offers: AIOffers | null;
  /** The plan the user picked. Yearly by default when the store sells it. */
  plan: AIPlan;
  setPlan: (plan: AIPlan) => void;
  /** The offer of the picked plan. */
  offer: AIOffer | null;
}

/** The AI subscription's plans, loaded from the store, and which one is picked. */
export function useAIPlans(): AIPlans {
  const [offers, setOffers] = useState<AIOffers | null>(null);
  const [picked, setPlan] = useState<AIPlan | null>(null);

  useEffect(() => {
    let active = true;
    getAIOffers().then(o => {
      if (active) setOffers(o);
    });
    return () => {
      active = false;
    };
  }, []);

  const plan: AIPlan = picked && offers?.[picked] ? picked : offers?.annual ? 'annual' : 'monthly';
  return { offers, plan, setPlan, offer: offers?.[plan] ?? null };
}
