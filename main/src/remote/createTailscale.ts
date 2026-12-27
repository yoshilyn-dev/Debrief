import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { z } from 'zod';

const HTTPS_PORT = 8443;
// `serve` waits for you when it is not allowed in your network yet.
const PATIENCE = 10_000;
const AGAIN = 'Then turn this on again.';

const statusSchema = z.object({
  BackendState: z.string(),
  Self: z.object({ DNSName: z.string() }).nullish(),
  CertDomains: z.array(z.string()).nullish(),
});

const portsSchema = z.object({
  TCP: z
    .record(z.string(), z.object({ HTTPS: z.boolean().optional() }))
    .nullish(),
  Web: z
    .record(
      z.string(),
      z.object({
        Handlers: z
          .record(z.string(), z.object({ Proxy: z.string().optional() }))
          .nullish(),
      })
    )
    .nullish(),
  AllowFunnel: z.record(z.string(), z.boolean()).nullish(),
});
const serveSchema = portsSchema
  .extend({ Foreground: z.record(z.string(), portsSchema).nullish() })
  .nullable()
  .transform((settings) => settings ?? {});
type Ports = z.infer<typeof portsSchema>;

const runFile = promisify(execFile);

const findTailscale = () => {
  const usual = join(
    process.env.ProgramFiles ?? 'C:\\Program Files',
    'Tailscale/tailscale.exe'
  );
  return existsSync(usual) ? usual : 'tailscale';
};

const runTailscale = async (...args: string[]) => {
  const running = runFile(findTailscale(), args, {
    timeout: PATIENCE,
    windowsHide: true,
    maxBuffer: 10_000_000,
  });
  running.child.stdin?.end();
  return (await running).stdout;
};

const readFailure = (error: unknown) => {
  const { code, stdout, stderr } = error as Record<string, unknown>;
  const said = [stderr, stdout].filter(Boolean).join('\n').trim();
  return { isMissing: code === 'ENOENT', said };
};

const read = <T>(schema: z.ZodType<T>, text: string) => {
  try {
    return schema.parse(JSON.parse(text));
  } catch (cause) {
    const why = `Debrief does not understand this version of Tailscale. Update both. ${AGAIN}`;
    throw new Error(why, { cause });
  }
};

const isOnPort = (host: string) => host.endsWith(`:${HTTPS_PORT}`);
const toTarget = (port: number) => `http://127.0.0.1:${port}`;

const listHandlers = ({ Web }: Ports) =>
  Object.entries(Web ?? {})
    .filter(([host]) => isOnPort(host))
    .flatMap(([, { Handlers }]) => Object.entries(Handlers ?? {}));

const hasFunnel = ({ AllowFunnel }: Ports) =>
  Object.entries(AllowFunnel ?? {}).some(
    ([host, isAllowed]) => isAllowed && isOnPort(host)
  );

const isOurs = (port: number, [path, handler]: [string, { Proxy?: string }]) =>
  path === '/' && handler.Proxy === toTarget(port);

/** Never Funnel, which would open Debrief to everybody on the internet. */
export const createTailscale = (
  run: (...args: string[]) => Promise<string> = runTailscale
) => {
  const readHost = async () => {
    const text = await run('status', '--json', '--peers=false').catch(
      (error) => {
        const why = readFailure(error).isMissing
          ? 'Tailscale is not installed on this computer. Get it from tailscale.com/download and sign in.'
          : 'Tailscale is not running. Start it on this computer.';
        throw new Error(`${why} ${AGAIN}`);
      }
    );
    const { BackendState, Self, CertDomains } = read(statusSchema, text);
    if (BackendState === 'NeedsLogin' || BackendState === 'NoState') {
      throw new Error(
        `You are signed out of Tailscale. Sign in on this computer. ${AGAIN}`
      );
    }
    if (BackendState === 'NeedsMachineAuth') {
      throw new Error(
        `This computer is not approved in your Tailscale network yet. Approve it at login.tailscale.com/admin/machines. ${AGAIN}`
      );
    }
    if (BackendState !== 'Running') {
      throw new Error(
        `Tailscale is not connected. Connect it on this computer. ${AGAIN}`
      );
    }
    const host = Self?.DNSName.replace(/\.$/, '').toLowerCase();
    if (!host || !CertDomains?.length) {
      throw new Error(
        `HTTPS certificates are off in Tailscale. Turn them on at login.tailscale.com/admin/dns. ${AGAIN}`
      );
    }
    return host;
  };

  const readSettings = async () => {
    const text = await run('serve', 'status', '--json').catch((error) => {
      const { said } = readFailure(error);
      throw new Error(`Tailscale did not show its settings. ${said}`.trim());
    });
    return read(serveSchema, text);
  };

  /** Anything else on our port stays as it is. */
  const isServed = async (port: number) => {
    const settings = await readSettings();
    const others = Object.values(settings.Foreground ?? {});
    if ([settings, ...others].some(hasFunnel)) {
      throw new Error(
        `Tailscale Funnel is on for port ${HTTPS_PORT}, and that is open to the whole internet. Turn Funnel off for it. ${AGAIN}`
      );
    }
    const isUsed = (ports: Ports) =>
      !!ports.TCP?.[HTTPS_PORT] || listHandlers(ports).length > 0;
    const own = listHandlers(settings);
    const isAllOurs =
      own.length > 0 &&
      own.every((handler) => isOurs(port, handler)) &&
      !!settings.TCP?.[HTTPS_PORT]?.HTTPS;
    if (others.some(isUsed) || (isUsed(settings) && !isAllOurs)) {
      throw new Error(
        `Something else already uses port ${HTTPS_PORT} in Tailscale Serve, so Debrief left it alone. Free that port. ${AGAIN}`
      );
    }
    return isAllOurs;
  };

  /** Does nothing when our setting is not there. */
  const close = async (port: number) => {
    const handlers = listHandlers(await readSettings());
    if (!handlers.some((handler) => isOurs(port, handler))) return;
    // With the path, others that were put beside ours stay.
    await run('serve', `--https=${HTTPS_PORT}`, '--set-path=/', 'off');
  };

  const serve = async (port: number) => {
    try {
      await run('serve', '--bg', `--https=${HTTPS_PORT}`, toTarget(port));
    } catch (error) {
      const { said } = readFailure(error);
      const link = said.match(/https:\/\/login\.tailscale\.com\/\S+/)?.[0];
      throw new Error(
        link
          ? `Serve is off in your Tailscale network. Turn it on at ${link} ${AGAIN}`
          : `Tailscale could not open the way to Debrief. ${said}`.trim()
      );
    }
    if (await isServed(port)) return;
    throw new Error(`Tailscale did not keep the setting for Debrief. ${AGAIN}`);
  };

  return {
    /** Gives the address. An error says what you have to do first. */
    open: async (port: number) => {
      const host = await readHost();
      if (!(await isServed(port))) {
        try {
          await serve(port);
        } catch (error) {
          await close(port).catch(console.error);
          throw error;
        }
      }
      return `https://${host}:${HTTPS_PORT}`;
    },
    close,
  };
};
