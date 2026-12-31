import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { z } from 'zod';

import { isInside, isSame } from '../isInside';

import { SERVERS } from './plugin';

type Args = Record<string, unknown>;
export type Step = {
  tool: string;
  input: Record<string, unknown>;
  /** One of our own tools, or what `agy` reads to use them. */
  isOwn?: boolean;
};

const OWN_TOOLS: Record<string, string> = {
  hand_over: 'StructuredOutput',
  ask_user: 'AskUserQuestion',
  show_plan: 'ExitPlanMode',
};
/** `agy` writes down here how our tools work, and reads it before it uses one. */
const TOOL_NOTES = Object.values(SERVERS).map((name) =>
  join(homedir(), '.gemini/antigravity-cli/mcp', name)
);

const ownCallSchema = z.object({
  ServerName: z.string(),
  ToolName: z.string(),
  Arguments: z.record(z.string(), z.unknown()).default({}),
});
const swapSchema = z.object({ Target: z.string(), Replacement: z.string() }).or(
  z
    .object({ TargetContent: z.string(), ReplacementContent: z.string() })
    .transform((swap) => ({
      Target: swap.TargetContent,
      Replacement: swap.ReplacementContent,
    }))
);

const readText = (args: Args, ...keys: string[]) =>
  keys.map((key) => args[key]).find((value) => typeof value === 'string');

const quote = (path: string) => `'${path.replaceAll("'", "''")}'`;

/**
 * What a step of `agy` is called at Claude, so that the same rules count. Null
 * for all it can't be sure of. The names differ from model to model.
 */
export const translateStep = (
  name: string,
  args: Args,
  folder: string
): Step | null => {
  const findPath = (...keys: string[]) => {
    const path = readText(args, ...keys);
    // `agy` could read these another way than we do.
    if (!path || /^~|^\w+:\/\//.test(path)) return null;
    return resolve(folder, path);
  };
  const edit = (path: string | null, swaps: unknown): Step | null => {
    const read = z.array(swapSchema).min(1).safeParse(swaps);
    if (!path || !read.success) return null;
    const list = (key: 'Target' | 'Replacement') =>
      read.data.map((swap) => swap[key]).join('\n…\n');
    return {
      tool: 'Edit',
      input: {
        file_path: path,
        old_string: list('Target'),
        new_string: list('Replacement'),
      },
    };
  };

  switch (name) {
    case 'run_command': {
      const command = readText(args, 'CommandLine');
      if (!command) return null;
      if (args.Cwd === undefined)
        return { tool: 'PowerShell', input: { command } };
      const cwd = findPath('Cwd');
      if (!cwd) return null;
      const go = isSame(cwd, folder) ? '' : `cd ${quote(cwd)}; `;
      return { tool: 'PowerShell', input: { command: go + command } };
    }
    case 'read_file':
    case 'view_file': {
      const path = findPath('Path', 'AbsolutePath');
      if (!path) return null;
      const isOwn = TOOL_NOTES.some((notes) => isInside(path, notes));
      return { tool: 'Read', input: { file_path: path }, isOwn };
    }
    case 'list_dir': {
      const path = findPath('DirectoryPath');
      return path ? { tool: 'Glob', input: { path, pattern: '*' } } : null;
    }
    case 'find_by_name': {
      const path = findPath('SearchDirectory');
      const pattern = readText(args, 'Pattern') ?? '*';
      return path ? { tool: 'Glob', input: { path, pattern } } : null;
    }
    case 'grep_search': {
      const path = findPath('SearchPath');
      const pattern = readText(args, 'Query');
      return path && pattern
        ? { tool: 'Grep', input: { path, pattern } }
        : null;
    }
    case 'write_file':
    case 'write_to_file': {
      const path = findPath('Path', 'TargetFile');
      const content = readText(args, 'Content', 'CodeContent');
      if (!path || content === undefined) return null;
      return { tool: 'Write', input: { file_path: path, content } };
    }
    case 'edit_file':
      return edit(findPath('Path'), args.Edits ?? [args]);
    case 'replace_file_content':
      return edit(findPath('TargetFile'), [args]);
    case 'multi_replace_file_content':
      return edit(findPath('TargetFile'), args.ReplacementChunks);
    case 'read_url_content': {
      const url = readText(args, 'Url');
      return url ? { tool: 'WebFetch', input: { url } } : null;
    }
    case 'search_web': {
      const query = readText(args, 'query');
      return query ? { tool: 'WebSearch', input: { query } } : null;
    }
    case 'call_mcp_tool': {
      const { data: call } = ownCallSchema.safeParse(args);
      if (!call) return null;
      const input = call.Arguments;
      if (call.ServerName === SERVERS.office) {
        return { tool: `mcp__office__${call.ToolName}`, input, isOwn: true };
      }
      const tool = OWN_TOOLS[call.ToolName];
      if (call.ServerName !== SERVERS.debrief || !tool) return null;
      return { tool, input, isOwn: true };
    }
    default:
      return null;
  }
};
