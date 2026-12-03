import { useEffect, useState } from 'react';
import { getAIOffer, type AIOffer } from '../services/billing';

/** The AI subscription's price and free trial, loaded from the store (null until known). */
export function useAIOffer(): AIOffer | null {
  const [offer, setOffer] = useState<AIOffer | null>(null);
  useEffect(() => {
    let active = true;
    getAIOffer().then(o => {
      if (active) setOffer(o);
    });
    return () => {
      active = false;
    };
  }, []);
  return offer;
}
