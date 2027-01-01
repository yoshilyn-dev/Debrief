import { PHONE_REQUESTS } from '~/constants/phoneRequests';
import type { BoardSchema } from '~shared/board';
import type {
  OfficeBridge,
  OfficeEvent,
  Reply,
  RequestName,
  RequestResult,
  TicketPayloadSchema,
} from '~shared/contract';

/** The computer sends something every 15 seconds. */
const SILENT_AFTER = 30_000;
const NO_ANSWER_AFTER = 5000;
const TRY_AGAIN_AFTER = 5000;
const ASK_AGAIN_AFTER = 15_000;
const HEARD_KEY = 'phone-heard';
const NO_CONNECTION = 'No connection to your computer.';
const NO_ANSWER =
  'No answer from your computer. It can still have arrived, so look before you try again.';

export type PushState = {
  /** The public key that a push address is made with. */
  key: string;
  /** The computer has a push address of this phone. */
  on: boolean;
};

export type Connection = {
  /** `pairing`: this phone is not paired, or no longer. */
  status: 'starting' | 'pairing' | 'online' | 'offline';
  /** Only while it is offline. */
  heardAt: number | null;
};

type Events = {
  addEventListener: (
    name: string,
    listener: (event: { data?: string }) => void
  ) => void;
  close: () => void;
};

type Props = {
  openEvents: () => Events;
  send: (path: string, request: RequestInit) => Promise<Response>;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
};

const refuse = (message: string) => ({ error: { message } });

const isReply = (value: unknown): value is Reply<unknown> =>
  typeof value === 'object' &&
  value !== null &&
  ('result' in value || 'error' in value);

const mayAsk = (name: RequestName, payload: unknown) =>
  PHONE_REQUESTS.includes(name) &&
  !(
    typeof payload === 'object' &&
    payload !== null &&
    'choice' in payload &&
    payload.choice === 'always'
  );

const createListeners = <T>() => {
  const all = new Set<(value: T) => void>();
  return {
    add: (listener: (value: T) => void) => {
      all.add(listener);
      return () => {
        all.delete(listener);
      };
    },
    tell: (value: T) => {
      for (const listener of all) listener(value);
    },
  };
};

/** The way from a phone to Debrief. It comes back by itself, but sends nothing. */
export const createConnection = ({ openEvents, send, storage }: Props) => {
  const changes = createListeners<void>();
  const returns = createListeners<void>();
  const boards = createListeners<BoardSchema>();
  const chats = createListeners<OfficeEvent>();
  const tickets = createListeners<TicketPayloadSchema>();
  let now: Connection = { status: 'starting', heardAt: null };
  let heardAt = Number(storage.getItem(HEARD_KEY)) || null;
  let events: Events | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let requests = new AbortController();
  /** Goes up each time, so an answer from before counts no more. */
  let turn = 0;
  let isOn = false;
  let isChecking = false;
  /** The last try for live events got nothing. */
  let isRefused = false;

  const become = (status: Connection['status']) => {
    if (status === now.status) return;
    now = { status, heardAt: status === 'offline' ? heardAt : null };
    changes.tell();
  };

  const cut = () => {
    turn += 1;
    isChecking = false;
    clearTimeout(timer);
    events?.close();
    events = null;
  };
  const cutRequests = () => {
    requests.abort();
    requests = new AbortController();
  };

  /** Without a body it only reads. */
  const reach = async (path: string, signal: AbortSignal, body?: object) => {
    try {
      const response = await send(path, {
        signal,
        ...(body && {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      });
      if (response.status === 401) return 'not paired';
      const reply: unknown = await response.json();
      return isReply(reply) ? reply : null;
    } catch {
      return null;
    }
  };

  const leave = () => {
    cut();
    heardAt = null;
    storage.removeItem(HEARD_KEY);
    become('pairing');
    cutRequests();
    // Remote access can be turned on again, and this phone may still be known.
    timer = setTimeout(check, ASK_AGAIN_AFTER);
  };

  const wait = () => {
    cut();
    isRefused = false;
    const isPairing = now.status === 'pairing';
    if (!isPairing) become('offline');
    cutRequests();
    timer = setTimeout(check, isPairing ? ASK_AGAIN_AFTER : TRY_AGAIN_AFTER);
  };

  const connect = () => {
    cut();
    const opened = openEvents();
    events = opened;
    let isNew = true;
    timer = setTimeout(() => {
      isRefused = true;
      check();
    }, SILENT_AFTER);

    const hear = (name: string, handle?: (data: string) => void) =>
      opened.addEventListener(name, ({ data }) => {
        if (events !== opened) return;
        heardAt = Date.now();
        clearTimeout(timer);
        timer = setTimeout(check, SILENT_AFTER);
        isRefused = false;
        become('online');
        if (isNew) {
          isNew = false;
          storage.setItem(HEARD_KEY, String(heardAt));
          returns.tell();
        }
        if (data) handle?.(data);
      });
    hear('ping', () => storage.setItem(HEARD_KEY, String(heardAt)));
    hear('board', (data) => boards.tell(JSON.parse(data)));
    hear('chat', (data) => chats.tell(JSON.parse(data)));
    hear('openTicket', (data) => tickets.tell(JSON.parse(data)));
    opened.addEventListener('closed', () => {
      if (events === opened) leave();
    });
    opened.addEventListener('error', () => {
      if (events !== opened) return;
      if (isNew) isRefused = true;
      check();
    });
  };

  /** The live events don't tell why they stopped, so this finds out. */
  async function check() {
    if (isChecking) return;
    cut();
    isChecking = true;
    const own = turn;
    const answer = await reach(
      '/api/request',
      AbortSignal.timeout(NO_ANSWER_AFTER),
      { name: 'listBoards' }
    );
    if (own !== turn) return;
    if (answer === 'not paired') leave();
    else if (!answer || isRefused) wait();
    else connect();
  }

  const ask = async <T>(path: string, body?: object): Promise<Reply<T>> => {
    if (now.status !== 'online') return refuse(NO_CONNECTION);
    const { signal } = requests;
    const answer = await reach(path, signal, body);
    if (answer === 'not paired') {
      leave();
      return refuse('This phone is no longer paired.');
    }
    if (answer) return answer as Reply<T>;
    if (!signal.aborted) check();
    return refuse(NO_ANSWER);
  };

  const request = async <N extends RequestName>(
    name: N,
    payload: unknown
  ): Promise<Reply<RequestResult[N]>> =>
    mayAsk(name, payload)
      ? ask('/api/request', { name, payload })
      : refuse('Do this on your computer.');

  const bridge: OfficeBridge = {
    request,
    onBoard: boards.add,
    onOpenTicket: tickets.add,
    onEvent: chats.add,
  };

  return {
    bridge,
    read: () => now,
    onChange: changes.add,
    /** Something can have been missed, so read everything again. */
    onReturn: returns.add,
    start: () => {
      isOn = true;
      check();
    },
    stop: () => {
      isOn = false;
      cut();
    },
    /** A phone that was asleep has stopped its clocks too. */
    wake: () => {
      const isQuiet = Date.now() - (heardAt ?? 0) >= SILENT_AFTER;
      if (isOn && (!events || isQuiet)) check();
    },
    readPush: () => ask<PushState>('/api/push'),
    /** Null takes the address of this phone away. */
    savePush: (subscription: PushSubscriptionJSON | null) =>
      ask<null>('/api/push', { subscription }),
    /** `isSpent`: only a new code helps. */
    pair: async (code: string, name: string) => {
      const signal = AbortSignal.timeout(ASK_AGAIN_AFTER);
      const answer = await reach('/api/pair', signal, { code, name });
      if (answer === null || answer === 'not paired') {
        return {
          problem: 'No answer from your computer. Try again.',
          isSpent: false,
        };
      }
      if ('error' in answer) {
        return { problem: answer.error.message, isSpent: true };
      }
      return { problem: '', isSpent: true };
    },
  };
};
