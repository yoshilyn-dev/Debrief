import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PATIENCE = 120_000;

/** Gives every byte. `env` comes on top of what Debrief itself has. */
export const readGitBytes = async (
  folder: string,
  input: string | Buffer,
  args: string[],
  env: Record<string, string> = {}
): Promise<Buffer> => {
  const running = run('git', ['-C', folder, ...args], {
    timeout: PATIENCE,
    windowsHide: true,
    maxBuffer: 100_000_000,
    encoding: 'buffer',
    env: { ...process.env, ...env },
  });
  // Git can be done before it read all of it.
  running.child.stdin?.on('error', () => undefined).end(input);
  try {
    return (await running).stdout;
  } catch (error) {
    const { stderr, stdout } = error as { stderr?: Buffer; stdout?: Buffer };
    const said = [stderr, stdout]
      .map((bytes) => bytes?.toString())
      .filter(Boolean)
      .join('\n')
      .trim();
    const { code, killed } = error as { code?: unknown; killed?: boolean };
    throw Object.assign(new Error(said || 'Git could not be started.'), {
      code,
      /** Some answers of Git come with an exit code. */
      stdout,
      /** True when it took too long. */
      killed,
    });
  }
};

export const feedGit = async (
  folder: string,
  input: string,
  ...args: string[]
) => (await readGitBytes(folder, input, args)).toString().trimEnd();

export const runGit = (folder: string, ...args: string[]) =>
  feedGit(folder, '', ...args);
