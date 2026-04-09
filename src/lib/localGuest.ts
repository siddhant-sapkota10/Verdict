import AsyncStorage from '@react-native-async-storage/async-storage';

const LOCAL_GUEST_ID_KEY = 'verdict.local_guest_id';
const memoryStorage = new Map<string, string>();

function generateLocalGuestId() {
  return `local_guest_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

async function getStoredValue(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch (error) {
    console.warn('Local guest AsyncStorage unavailable, using memory fallback:', error);
    return memoryStorage.get(key) ?? null;
  }
}

async function setStoredValue(key: string, value: string): Promise<void> {
  try {
    await AsyncStorage.setItem(key, value);
  } catch (error) {
    console.warn('Local guest AsyncStorage unavailable, using memory fallback:', error);
    memoryStorage.set(key, value);
  }
}

export async function getOrCreateLocalGuestId(): Promise<string> {
  const existingGuestId = await getStoredValue(LOCAL_GUEST_ID_KEY);
  if (existingGuestId) {
    return existingGuestId;
  }

  const nextGuestId = generateLocalGuestId();
  await setStoredValue(LOCAL_GUEST_ID_KEY, nextGuestId);
  return nextGuestId;
}
