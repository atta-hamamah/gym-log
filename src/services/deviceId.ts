import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateId } from '../utils/generateId';

const KEY = '@gym_log_device_id';
let cached: Promise<string> | null = null;

/**
 * A random ID for this install, made once and kept on the device. The server
 * uses it to give one free Aura card a week without an account
 * (convex/freeAura.ts). It identifies nothing about the person.
 */
export function getDeviceId(): Promise<string> {
  if (!cached) {
    cached = (async () => {
      const saved = await AsyncStorage.getItem(KEY);
      if (saved) return saved;
      const id = generateId();
      await AsyncStorage.setItem(KEY, id);
      return id;
    })().catch(e => {
      cached = null;
      throw e;
    });
  }
  return cached;
}
