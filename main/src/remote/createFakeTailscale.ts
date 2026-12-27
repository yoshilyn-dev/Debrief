type Settings = {
  TCP?: Record<string, object>;
  Web?: Record<string, { Handlers: Record<string, { Proxy?: string }> }>;
  AllowFunnel?: Record<string, boolean>;
  Foreground?: Record<string, Settings>;
};

const HOST = 'den.tail1.ts.net';
const PLACE = `${HOST}:8443`;

/** Stands in for the program. Tests never touch the real one. */
export const createFakeTailscale = () => {
  const fake = {
    calls: [] as string[][],
    status: {
      BackendState: 'Running',
      Self: { DNSName: `${HOST}.` },
      CertDomains: [HOST] as string[] | null,
    },
    settings: null as Settings | null,
    /** Thrown by a command that starts with these words. */
    fails: {} as Record<string, object>,
    run: async (...args: string[]) => {
      fake.calls.push(args);
      const said = args.join(' ');
      const failure = Object.entries(fake.fails).find(([start]) =>
        said.startsWith(start)
      );
      if (failure) throw Object.assign(new Error(said), failure[1]);
      if (args[0] === 'status') return JSON.stringify(fake.status);
      if (args[1] === 'status') return JSON.stringify(fake.settings);
      const { TCP, Web, ...rest } = fake.settings ?? {};
      const { '/': _, ...others } = Web?.[PLACE]?.Handlers ?? {};
      if (args.at(-1) === 'off') {
        const { 8443: __, ...ports } = TCP ?? {};
        const { [PLACE]: ___, ...places } = Web ?? {};
        fake.settings = Object.keys(others).length
          ? { ...rest, TCP, Web: { ...Web, [PLACE]: { Handlers: others } } }
          : { ...rest, TCP: ports, Web: places };
        return '';
      }
      const Handlers = { ...others, '/': { Proxy: args.at(-1) } };
      fake.settings = {
        ...rest,
        TCP: { ...TCP, 8443: { HTTPS: true } },
        Web: { ...Web, [PLACE]: { Handlers } },
      };
      return '';
    },
  };
  return fake;
};
