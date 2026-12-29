type Listener = () => void;

const listeners = new Set<Listener>();

/** What you typed and did not save, kept in this window. */
export const savedDrafts = {
  subscribe: (listener: Listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Text, so it only changes when the drafts do. */
  readText: (stored: string) => localStorage.getItem(stored),
  readAll: <T>(stored: string): Record<string, T> => {
    try {
      return JSON.parse(localStorage.getItem(stored) ?? 'null') ?? {};
    } catch {
      return {};
    }
  },
  put: <T>(stored: string, key: string, value: T | null) => {
    const { [key]: _, ...others } = savedDrafts.readAll<T>(stored);
    const next = value ? { ...others, [key]: value } : others;
    localStorage.setItem(stored, JSON.stringify(next));
    for (const listener of listeners) listener();
  },
};
