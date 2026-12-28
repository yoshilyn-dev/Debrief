const HOSTS = ['api.github.com', 'raw.githubusercontent.com', 'skills.sh'];
const PATIENCE = 20_000;

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

type Answer = { status: number; headers: Headers; bytes: Buffer };

/**
 * The only way out for online skills. It sends no token and no cookie, and
 * never follows a redirect, as that could lead to any other place.
 */
export const createAskWeb =
  (fetch: Fetch) =>
  async (url: string, most: number): Promise<Answer> => {
    const { origin, hostname } = new URL(url);
    if (origin !== `https://${hostname}` || !HOSTS.includes(hostname)) {
      throw new Error(`Debrief does not ask ${origin} for skills.`);
    }
    const who = hostname === 'skills.sh' ? hostname : 'GitHub';
    const stop = new AbortController();
    const giveUp = () => stop.abort();
    let timer = setTimeout(giveUp, PATIENCE);
    const ask = async <T>(work: Promise<T>) => {
      try {
        return await work;
      } catch {
        throw new Error(
          stop.signal.aborted
            ? `${who} did not answer within 20 seconds.`
            : `${who} could not be reached. Is this computer online?`
        );
      }
    };
    try {
      const { status, headers, body, type } = await ask(
        fetch(url, {
          redirect: 'manual',
          credentials: 'omit',
          signal: stop.signal,
          headers: { 'user-agent': 'Debrief' },
        })
      );
      if (type === 'opaqueredirect' || (status >= 300 && status < 400)) {
        throw new Error(
          `${who} sent Debrief on to another address, so it stopped there. Was this renamed or moved?`
        );
      }
      const reader = body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (reader) {
        const { done, value } = await ask(reader.read());
        if (done) break;
        size += value.length;
        if (size > most) {
          throw new Error(`The answer of ${who} is bigger than expected.`);
        }
        chunks.push(value);
        clearTimeout(timer);
        timer = setTimeout(giveUp, PATIENCE);
      }
      return { status, headers, bytes: Buffer.concat(chunks) };
    } finally {
      clearTimeout(timer);
      stop.abort();
    }
  };
