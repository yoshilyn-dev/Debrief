// `agy` runs this for every step (`hook`) and for our tools (`mcp`). Without
// Debrief's variables you use `agy` yourself, and then it changes nothing.
const { connect } = require('node:net');

const [, , kind, name] = process.argv;
const { DEBRIEF_PIPE: pipe, DEBRIEF_KEY: key } = process.env;
/** Just under the time `agy` waits, as it goes on without an answer. */
const PATIENCE = 23 * 60 * 60_000;

const answer = (reply) =>
  process.stdout.write(JSON.stringify(reply), () => process.exit(0));
const deny = () =>
  answer({ decision: 'deny', reason: 'Debrief did not answer.' });

const readAll = async () => {
  const parts = [];
  for await (const part of process.stdin) parts.push(part);
  return Buffer.concat(parts).toString('utf8');
};

const askDebrief = async () => {
  const step = JSON.parse(await readAll());
  let said = '';
  const socket = connect(pipe, () =>
    socket.write(`${JSON.stringify({ key, kind, step })}\n`)
  );
  socket.setEncoding('utf8').on('data', (part) => {
    said += part;
  });
  socket.on('error', deny);
  socket.on('end', () => {
    try {
      const { decision, reason } = JSON.parse(said);
      if (decision === 'allow') answer({ decision });
      else answer({ decision: 'deny', reason });
    } catch {
      deny();
    }
  });
  setTimeout(deny, PATIENCE);
};

const passOn = () => {
  const socket = connect(pipe, () => {
    socket.write(`${JSON.stringify({ key, kind, name })}\n`);
    process.stdin.pipe(socket);
    socket.pipe(process.stdout);
  });
  socket.on('error', () => process.exit(1));
  socket.on('close', () => process.exit(0));
};

/** A server without tools, so that your own `agy` shows no error. */
const offerNothing = async () => {
  const { createInterface } = require('node:readline');
  for await (const line of createInterface({ input: process.stdin })) {
    if (!line.trim()) continue;
    const { id, method, params } = JSON.parse(line);
    if (id === undefined) continue;
    const results = {
      initialize: {
        protocolVersion: params?.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'debrief', version: '1' },
      },
      'tools/list': { tools: [] },
    };
    const result = results[method] ?? {};
    process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  }
};

if (kind === 'hook') {
  if (pipe) askDebrief().catch(deny);
  else answer({});
} else if (pipe) passOn();
else offerNothing();
