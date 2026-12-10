/** Web preview only: localStorage (no keychain in browsers). */
export const secureStore = {
  get: async (k: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
  set: async (k: string, v: string) => localStorage.setItem(k, v),
  del: async (k: string) => localStorage.removeItem(k),
};
