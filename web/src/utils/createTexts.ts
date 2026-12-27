const KEY = 'phone-texts';

type Texts = Record<string, string>;

const parse = (saved: string | null): Texts => {
  try {
    return JSON.parse(saved ?? '{}');
  } catch {
    return {};
  }
};

/** What you typed and did not send, also when the phone closes the page. */
export const createTexts = (
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
) => {
  let texts = parse(storage.getItem(KEY));
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };

  return {
    read: (name: string) => texts[name] ?? '',
    write: (name: string, text: string) => {
      const { [name]: _, ...others } = texts;
      texts = text ? { ...others, [name]: text } : others;
      try {
        storage.setItem(KEY, JSON.stringify(texts));
      } catch {
        // Too long to keep. It is still there until the page closes.
      }
      tell();
    },
    clear: () => {
      texts = {};
      storage.removeItem(KEY);
      tell();
    },
    onChange: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
