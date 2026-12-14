import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

// A display preference remembered on this device.
export function useStoredChoice<T extends string>(key: string, choices: readonly T[], fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key).then((stored) => {
      const found = choices.find((choice) => choice === stored);
      if (active && found) setValue(found);
    }).catch(() => undefined);
    return () => { active = false; };
  // The choices are fixed for each key.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const choose = useCallback((next: T) => {
    setValue(next);
    void AsyncStorage.setItem(key, next).catch((error: unknown) => console.error('Unable to save a display choice:', error));
  }, [key]);
  return [value, choose];
}
