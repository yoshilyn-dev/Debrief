import type {
  CanUseTool,
  HookInput,
  Options,
  PermissionMode,
  PermissionResult,
} from '@anthropic-ai/claude-agent-sdk';

import { readRules, readRulesIn } from '../board/readRules';
import { CLAUDE_FOLDER } from '../claude/claudeFolder';
import { isInside } from '../isInside';

import { isHarmful } from './isHarmful';
import { allowsPart, judgeRules, type RuleSet, SHELLS } from './judgeRules';
import { onlyLooks } from './onlyLooks';
import { PROTECTED } from './places';
import type { Step } from './translateStep';

type Props = {
  options: Options;
  folder: string;
  isOwnCopy: boolean;
  mode: PermissionMode;
  step: Step;
  stepId: string;
  transcript: string;
  signal: AbortSignal;
};
type Verdict = PermissionResult;

const EDITS = ['Edit', 'Write'];

const deny = (message: string): Verdict => ({ behavior: 'deny', message });
const ALLOW: Verdict = { behavior: 'allow' };

const nameOf = (rule: string) => rule.split('(')[0]?.trim() ?? '';
const isSameTool = (name: string, tool: string) =>
  name === tool || (SHELLS.includes(name) && SHELLS.includes(tool));

/** Null when the agent may use it at all. */
const checkTools = ({ options, step }: Props) => {
  const agent = options.agents?.[options.agent ?? ''];
  const listed = Array.isArray(options.tools) ? options.tools : undefined;
  const lists = [listed, agent?.tools].filter((list) => list !== undefined);
  const has = (list: string[]) =>
    list.some((name) => isSameTool(nameOf(name), step.tool));
  const denied = listDenied(options).filter((rule) => !rule.includes('('));
  if (lists.every(has) && !has(denied)) return null;
  return deny(`You may not use ${step.tool}. Go on without it.`);
};

const listDenied = ({ agents, agent, disallowedTools = [] }: Options) => [
  ...disallowedTools,
  ...(agents?.[agent ?? '']?.disallowedTools ?? []),
];

const askHooks = async (props: Props): Promise<string | undefined> => {
  const { options, folder, mode, step, stepId, transcript, signal } = props;
  const input: HookInput = {
    hook_event_name: 'PreToolUse',
    session_id: options.sessionId ?? options.resume ?? '',
    transcript_path: transcript,
    cwd: folder,
    permission_mode: mode,
    tool_name: step.tool,
    tool_input: step.input,
    tool_use_id: stepId,
  };
  for (const { matcher, hooks } of options.hooks?.PreToolUse ?? []) {
    if (matcher && !new RegExp(`^(${matcher})$`).test(step.tool)) continue;
    for (const hook of hooks) {
      const said = await hook(input, stepId, { signal });
      const own =
        'hookSpecificOutput' in said ? said.hookSpecificOutput : undefined;
      if (own?.hookEventName !== 'PreToolUse') continue;
      if (own.permissionDecision !== 'deny') continue;
      return own.permissionDecisionReason ?? 'This is not allowed here.';
    }
  }
};

const readRuleSets = async ({ options, folder }: Props): Promise<RuleSet[]> => {
  const { settings } = options;
  const given = typeof settings === 'object' ? settings.permissions : {};
  const [project, user] = await Promise.all([
    readRules(folder),
    readRulesIn(CLAUDE_FOLDER),
  ]);
  const { allow = [], ask = [], deny = [] } = given ?? {};
  const patterns = listDenied(options).filter((rule) => rule.includes('('));
  return [
    { base: folder, ...project },
    { base: CLAUDE_FOLDER, ...user },
    { base: folder, allow, ask, deny: [...deny, ...patterns] },
  ];
};

/** Whether a step of `agy` may be taken, the way Claude Code decides it. */
export const decideStep = async (props: Props): Promise<Verdict> => {
  const { options, folder, isOwnCopy, mode, step, stepId, signal } = props;
  const { tool, input } = step;
  const ask = async (
    details: Partial<Parameters<CanUseTool>[2]> = {}
  ): Promise<Verdict> => {
    if (!options.canUseTool) return deny('Nobody can allow this here.');
    const answer = await options.canUseTool(tool, input, {
      ...details,
      signal,
      toolUseID: stepId,
      requestId: stepId,
    });
    return answer ?? deny('Nobody allowed this.');
  };

  if (tool === 'AskUserQuestion' || tool === 'ExitPlanMode') {
    const reason = await askHooks(props);
    return reason ? deny(reason) : ask();
  }
  if (step.isOwn) return ALLOW;

  const refused = checkTools(props);
  if (refused) return refused;
  const reason = await askHooks(props);
  if (reason) return deny(reason);

  const sets = await readRuleSets(props);
  const verdict = judgeRules(sets, step, folder);
  if (verdict?.kind === 'deny') {
    return deny(`The rule ${verdict.rule} of the user does not allow this.`);
  }
  const isShell = SHELLS.includes(tool);
  const isEdit = EDITS.includes(tool);
  if (mode === 'plan' && (isShell || isEdit)) {
    return deny('You are still planning, so nothing may change yet.');
  }
  const path = String(input.file_path ?? '');
  const blocked = isEdit && !isInside(path, folder) && { blockedPath: path };
  if (verdict?.kind === 'ask') {
    const decisionReason = `Your rule ${verdict.rule} asks first.`;
    return ask({ ...blocked, decisionReason });
  }
  if (verdict?.kind === 'allow') return ALLOW;
  if (isEdit) {
    const isProtected = PROTECTED.test(path.slice(folder.length));
    const decisionReason = 'This can change what agents may do.';
    return ask({ ...blocked, ...(isProtected && { decisionReason }) });
  }
  if (isShell) {
    const isFine = (words: string[]) => allowsPart(sets, words);
    // A command could open a file that your rules keep closed.
    const isClosed = sets.some((set) =>
      [...set.deny, ...set.ask].some((rule) => nameOf(rule) === 'Read')
    );
    const command = String(input.command);
    const isSafe =
      !isClosed &&
      (onlyLooks(command, folder, isFine) ||
        (mode === 'auto' && !isHarmful(command, folder)));
    return isOwnCopy || isSafe ? ALLOW : ask();
  }
  return ALLOW;
};
