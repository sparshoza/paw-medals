import AsyncStorage from "@react-native-async-storage/async-storage";

/** Keys in use: `session`, `activeDog`, and one `run:<id>` per in-progress run. */
export async function getJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    // Unreadable or corrupt storage reads as empty rather than breaking the app.
    return null;
  }
}

export async function setJSON(key: string, v: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(v));
}

export async function removeKey(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
}

export async function removeKeysWithPrefix(prefix: string): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  const hits = keys.filter((k) => k.startsWith(prefix));
  if (hits.length > 0) await AsyncStorage.multiRemove(hits);
}
