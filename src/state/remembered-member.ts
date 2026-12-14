import AsyncStorage from '@react-native-async-storage/async-storage';

// The demo member this device opens as, until someone signs out. Demo members have no password, so this holds no secret.
// One member for the whole device, so signing out in one library never leaves another member behind in a second.
const key = 'demo-user';
const report = (error: unknown) => console.error('Unable to update the remembered member:', error);

export async function loadRememberedMember(serviceId: string): Promise<string | undefined> {
  try {
    const stored: unknown = JSON.parse(await AsyncStorage.getItem(key) ?? 'null');
    if (typeof stored !== 'object' || !stored) return undefined;
    const value = stored as { serviceId?: unknown; personId?: unknown };
    return value.serviceId === serviceId && typeof value.personId === 'string' ? value.personId : undefined;
  } catch { return undefined; }
}

export function rememberMember(serviceId: string, personId: string) {
  void AsyncStorage.setItem(key, JSON.stringify({ serviceId, personId })).catch(report);
}

export function forgetMember() {
  void AsyncStorage.removeItem(key).catch(report);
}
