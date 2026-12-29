import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import { agentDrafts } from '~/utils/agentDrafts';
import { ruleDrafts } from '~/utils/ruleDrafts';
import type { SetupSchema } from '~shared/board';
import type { RequestPayload } from '~shared/contract';

/** Asking for them starts Claude Code for a moment. */
const SERVERS_LAST = 5 * 60_000;

type Tick = {
  /** The agent. */
  name: string;
  path: string;
  /** Takes the file off the agent. */
  isOff: boolean;
};

const refresh = (client: QueryClient, keys: string[][]) =>
  Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));

export const useRulesQuery = (project: string) =>
  useQuery({
    queryKey: ['rules', project],
    queryFn: () => askOffice('listRules', { project }),
  });

export const useRuleQuery = (project: string, path: string) =>
  useQuery({
    // Not under `rules`, or a removed one would be read once more.
    queryKey: ['rule', project, path],
    queryFn: () => askOffice('readRule', { project, path }),
    // A new file can get the name of one that you removed.
    gcTime: 0,
  });

export const useRuleVersionsQuery = (project: string, path: string) =>
  useQuery({
    queryKey: ['rule-versions', project, path],
    queryFn: () => askOffice('listRuleVersions', { project, path }),
    gcTime: 0,
  });

export const useRuleMatchesQuery = (project: string, patterns: string[]) =>
  useQuery({
    queryKey: ['rule-matches', project, patterns],
    queryFn: () => askOffice('countRuleMatches', { project, patterns }),
    enabled: patterns.length > 0,
  });

export const useServersQuery = (project: string) =>
  useQuery({
    queryKey: ['servers', project],
    queryFn: () => askOffice('listMcpServers', { project }),
    staleTime: SERVERS_LAST,
  });

export const useCreateRule = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    scope: { id: 'rules' },
    mutationFn: async (name: string) => {
      const created = await askOffice('createRule', { project, name });
      // An older file in this place can have left one.
      ruleDrafts.write(project, created.path, null);
      return created;
    },
    onSettled: () =>
      refresh(client, [
        ['rules', project],
        ['setup', project],
      ]),
  });
};

/** One file can say when another one loads, so all of them are read again. */
const refreshRule = (client: QueryClient, project: string, path: string) =>
  refresh(client, [
    ['rules', project],
    ['rule', project],
    ['rule-versions', project, path],
  ]);

/** Its result has what is on the `disk` now, when that is why it stopped. */
export const useSaveRule = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['ruleFile', project],
    scope: { id: 'rules' },
    mutationFn: (file: Omit<RequestPayload<'saveRule'>, 'project'>) =>
      askOffice('saveRule', { project, ...file }),
    // Here and not at the call, so it also happens when you left the page.
    onSuccess: async (reply, { path }) => {
      await refreshRule(client, project, path);
      if (reply.saved) ruleDrafts.write(project, path, null);
    },
    onError: (_, { path }) => refreshRule(client, project, path),
  });
};

/** Keeps your text as a version, and goes on with the file as it is. */
export const useDropRule = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['ruleFile', project],
    scope: { id: 'rules' },
    mutationFn: (kept: { path: string; text: string }) =>
      askOffice('keepRuleVersion', { project, ...kept }),
    onSuccess: async (_, { path }) => {
      await refreshRule(client, project, path);
      ruleDrafts.write(project, path, null);
    },
  });
};

export const useRemoveRule = (project: string) => {
  const client = useQueryClient();
  return useMutation({
    // It also changes the files of the agents.
    scope: { id: 'agents' },
    mutationFn: async (path: string) => {
      const before = await askOffice('readSetup', { project });
      try {
        await askOffice('removeRule', { project, path });
      } finally {
        // Also after an error: the file can be gone before it.
        const [rules, { agents }] = await Promise.all([
          askOffice('listRules', { project }),
          askOffice('readSetup', { project }),
        ]);
        if (!rules.some((rule) => rule.path === path)) {
          ruleDrafts.write(project, path, null);
          for (const was of before.agents) {
            const now = agents.find(({ name }) => name === was.name) ?? was;
            const tick = { path, isOff: true };
            agentDrafts.followReads(project, was, now, tick);
          }
        }
      }
    },
    onSettled: () =>
      refresh(client, [
        ['rules', project],
        ['setup', project],
        ['board', project],
        ['agent-versions', project],
      ]),
  });
};

/** Puts a file in "Read first" of an agent, or takes it out. Saved at once. */
export const useTickReader = (project: string) => {
  const client = useQueryClient();
  const queryKey = ['setup', project];
  const mutationKey = ['tickReader', project];
  const change = (reads: string[], { path, isOff }: Tick) => {
    const others = reads.filter((one) => one !== path);
    if (isOff) return others;
    return reads.includes(path) ? reads : [...others, path];
  };
  const readAgentOf = async (name: string) => {
    const { agents } = await askOffice('readSetup', { project });
    const agent = agents.find((one) => one.name === name);
    if (!agent) throw new Error('That agent is gone.');
    return agent;
  };
  return useMutation({
    mutationKey,
    scope: { id: 'agents' },
    mutationFn: async (tick: Tick) => {
      const { name, path, isOff } = tick;
      // The file can have changed, so only this one path does.
      const was = await readAgentOf(name);
      if (was.reads.includes(path) === isOff) {
        const reads = change(was.reads, tick);
        await askOffice('saveAgent', { project, was: name, agent: { reads } });
      }
      const now = await readAgentOf(name);
      agentDrafts.followReads(project, was, now, tick);
    },
    onMutate: async (tick) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData<SetupSchema>(
        queryKey,
        (setup) =>
          setup && {
            ...setup,
            agents: setup.agents.map((agent) =>
              agent.name === tick.name
                ? { ...agent, reads: change(agent.reads, tick) }
                : agent
            ),
          }
      );
    },
    onSettled: () => {
      // Or a tick that still waits would jump back for a moment.
      if (client.isMutating({ mutationKey }) > 1) return;
      return refresh(client, [
        queryKey,
        ['board', project],
        ['agent-versions', project],
      ]);
    },
  });
};
