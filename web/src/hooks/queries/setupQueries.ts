import {
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import { agentDrafts } from '~/utils/agentDrafts';
import type { FlowSchema, SetupSchema } from '~shared/board';
import type { RequestPayload } from '~shared/contract';

type Gift = {
  name: string;
  skill: string;
  /** Takes the skill off the agent. */
  isOff?: boolean;
};

export const useSetupQuery = (project: string) =>
  useQuery({
    queryKey: ['setup', project],
    queryFn: () => askOffice('readSetup', { project }),
  });

export const useSaveFlow = (project: string) => {
  const client = useQueryClient();
  const queryKey = ['setup', project];
  const mutationKey = ['saveFlow', project];
  return useMutation({
    mutationKey,
    // One after another, so the last change is also the last to be saved.
    scope: { id: mutationKey.join() },
    mutationFn: (flow: FlowSchema) => askOffice('saveFlow', { project, flow }),
    onMutate: async (flow) => {
      await client.cancelQueries({ queryKey });
      const before = client.getQueryData<SetupSchema>(queryKey);
      client.setQueryData<SetupSchema>(
        queryKey,
        (setup) => setup && { ...setup, flow }
      );
      return { before };
    },
    onError: (_error, _flow, context) => {
      if (client.isMutating({ mutationKey }) > 1) return;
      client.setQueryData(queryKey, context?.before);
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey }) > 1) return;
      return client.invalidateQueries({ queryKey });
    },
  });
};

export const useFlowError = (project: string) =>
  useMutationState({
    filters: { mutationKey: ['saveFlow', project] },
    select: ({ state }) => state.error,
  }).at(-1) ?? null;

const useSetupChange = <T extends { project: string }>(
  mutationFn: (payload: T) => Promise<unknown>
) => {
  const client = useQueryClient();
  return useMutation({
    // One after another, because an agent is read and then written whole.
    scope: { id: 'agents' },
    mutationFn,
    onSuccess: (_, { project }) =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['setup', project] }),
        client.invalidateQueries({ queryKey: ['board', project] }),
      ]),
  });
};

export const useSaveAgent = () =>
  useSetupChange((payload: RequestPayload<'saveAgent'>) =>
    askOffice('saveAgent', payload)
  );

/** Saved at once, without anything that you typed and did not save. */
export const useGiveSkill = (project: string) => {
  const client = useQueryClient();
  const queryKey = ['setup', project];
  const mutationKey = ['giveSkill', project];
  const change = (skills: string[], { skill, isOff }: Gift) => {
    const others = skills.filter((one) => one !== skill);
    if (isOff) return others;
    return skills.includes(skill) ? skills : [...others, skill];
  };
  return useMutation({
    mutationKey,
    scope: { id: 'agents' },
    mutationFn: async (gift: Gift) => {
      const { name, skill, isOff = false } = gift;
      // The file can have changed, so only this one skill does.
      const { agents } = await askOffice('readSetup', { project });
      const agent = agents.find((one) => one.name === name);
      if (!agent) throw new Error('That agent is gone.');
      if (agent.skills.includes(skill) !== isOff) return;
      const skills = change(agent.skills, gift);
      await askOffice('saveAgent', { project, was: name, agent: { skills } });
    },
    onMutate: async (gift) => {
      const { name, skill, isOff } = gift;
      const isInDraft = isOff
        ? agentDrafts.removeSkill(project, name, skill)
        : agentDrafts.addSkill(project, name, skill);
      await client.cancelQueries({ queryKey });
      client.setQueryData<SetupSchema>(
        queryKey,
        (setup) =>
          setup && {
            ...setup,
            agents: setup.agents.map((agent) =>
              agent.name === name
                ? { ...agent, skills: change(agent.skills, gift) }
                : agent
            ),
          }
      );
      return { isInDraft };
    },
    onError: (_, { name, skill, isOff }, context) => {
      if (!context?.isInDraft) return;
      if (isOff) agentDrafts.addSkill(project, name, skill);
      else agentDrafts.removeSkill(project, name, skill);
    },
    onSettled: () => {
      // Or a tick that still waits would jump back for a moment.
      if (client.isMutating({ mutationKey }) > 1) return;
      return Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ['skills', project] }),
        client.invalidateQueries({ queryKey: ['board', project] }),
      ]);
    },
  });
};

export const useDeleteAgent = () =>
  useSetupChange((payload: RequestPayload<'deleteAgent'>) =>
    askOffice('deleteAgent', payload)
  );

export const useStartTeam = () =>
  useSetupChange((payload: RequestPayload<'startTeam'>) =>
    askOffice('startTeam', payload)
  );
