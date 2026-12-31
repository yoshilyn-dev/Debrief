import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type Socket } from 'node:net';

import { z } from 'zod';

export type Decision =
  { decision: 'allow' } | { decision: 'deny'; reason: string };

const helloSchema = z.discriminatedUnion('kind', [
  z.object({ key: z.string(), kind: z.literal('hook'), step: z.unknown() }),
  z.object({ key: z.string(), kind: z.literal('mcp'), name: z.string() }),
]);

type Props = {
  onStep: (step: unknown) => Promise<Decision>;
  onServer: (name: string, socket: Socket) => void;
};

const NEW_LINE = 10;

/** Where the plugin in `agy` reaches Debrief. Each turn has its own. */
export const openBridge = async ({ onStep, onServer }: Props) => {
  const key = randomUUID();
  const path = `\\\\.\\pipe\\debrief-${randomUUID()}`;
  const sockets = new Set<Socket>();

  const greet = async (socket: Socket, line: Buffer, rest: Buffer) => {
    const hello = helloSchema.parse(JSON.parse(line.toString('utf8')));
    if (hello.key !== key) throw new Error('Wrong key.');
    if (hello.kind === 'hook') {
      socket.end(JSON.stringify(await onStep(hello.step)));
      return;
    }
    socket.pause();
    if (rest.length) socket.unshift(rest);
    onServer(hello.name, socket);
  };

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    // The other side can end at any time. Without an answer it says no itself.
    socket.on('error', () => socket.destroy());
    let read = Buffer.alloc(0);
    const collect = (part: Buffer) => {
      read = Buffer.concat([read, part]);
      const end = read.indexOf(NEW_LINE);
      if (end < 0) return;
      socket.off('data', collect);
      greet(socket, read.subarray(0, end), read.subarray(end + 1)).catch(() =>
        socket.destroy()
      );
    };
    socket.on('data', collect);
  });
  server.listen(path);
  await once(server, 'listening');

  return {
    env: { DEBRIEF_PIPE: path, DEBRIEF_KEY: key },
    close: () => {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
};
