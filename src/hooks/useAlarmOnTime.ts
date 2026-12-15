import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { canRingOnTime } from '../../modules/rest-timer-notification';

/**
 * Whether the end-of-rest alarm rings on the second (see canRingOnTime).
 * Checked again whenever the app comes back, as the user changes it in the
 * phone's settings.
 */
export function useAlarmOnTime(): boolean {
  const [onTime, setOnTime] = useState(canRingOnTime);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') setOnTime(canRingOnTime());
    });
    return () => sub.remove();
  }, []);
  return onTime;
}
