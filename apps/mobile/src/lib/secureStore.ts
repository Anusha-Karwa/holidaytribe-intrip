import * as SecureStore from 'expo-secure-store';

/** Tokens live in the OS keychain/keystore on device. */
export const secureStore = {
  get: (k: string) => SecureStore.getItemAsync(k),
  set: (k: string, v: string) => SecureStore.setItemAsync(k, v),
  del: (k: string) => SecureStore.deleteItemAsync(k),
};
