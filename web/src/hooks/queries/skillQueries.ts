import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { askOffice } from '~/services/officeService';
import { agentDrafts } from '~/utils/agentDrafts';
import type { RequestPayload } from '~shared/contract';

type SkillPayload = RequestPayload<'readSkill'>;

export const useSkillsQuery = (project: string) =>
  useQuery({
    queryKey: ['skills', project],
    queryFn: () => askOffice('listSkills', { project }),
  });

export const useSkillQuery = ({ project, scope, name }: SkillPayload) =>
  useQuery({
    // Not under `skills`, or a removed one would be read once more.
    queryKey: ['skill', project, scope, name],
    queryFn: () => askOffice('readSkill', { project, scope, name }),
    // A new skill can get the name of one that you removed.
    gcTime: 0,
  });

const useSkillChange = <T>(
  project: string,
  mutationFn: (variables: T) => Promise<unknown>
) => {
  const client = useQueryClient();
  return useMutation({
    // Removing one also changes the files of the agents.
    scope: { id: 'agents' },
    mutationFn,
    // Also after an error: the agents can have changed before it.
    onSettled: () => {
      // Not waited for: it can go online.
      client.invalidateQueries({ queryKey: ['skill-sources', project] });
      return Promise.all(
        ['skills', 'setup', 'board'].map((key) =>
          client.invalidateQueries({ queryKey: [key, project] })
        )
      );
    },
  });
};

export const useCreateSkill = (project: string) =>
  useSkillChange(
    project,
    (skill: Omit<RequestPayload<'createSkill'>, 'project'>) =>
      askOffice('createSkill', { project, ...skill })
  );

export const useSaveSkill = (project: string) => {
  const client = useQueryClient();
  return useSkillChange(
    project,
    async (skill: Omit<RequestPayload<'saveSkill'>, 'project'>) => {
      const { scope, name } = skill;
      try {
        await askOffice('saveSkill', { project, ...skill });
      } finally {
        // Also after an error: the file can have changed before it.
        await client.invalidateQueries({
          queryKey: ['skill', project, scope, name],
        });
      }
    }
  );
};

export const usePickSkillFolder = (project: string) =>
  useMutation({
    mutationFn: () => askOffice('pickSkillFolder', { project }),
  });

export const useAddSkill = (project: string) =>
  useSkillChange(project, (_: undefined) => askOffice('addSkill', { project }));

type Removal = Pick<SkillPayload, 'scope' | 'name'> & {
  /** The agents that lose it. None when they keep it from the other folder. */
  agents: string[];
};

export const useRemoveSkill = (project: string) =>
  useSkillChange(project, async ({ scope, name, agents }: Removal) => {
    await askOffice('removeSkill', { project, scope, name });
    // Or saving what you typed about an agent would put it back.
    for (const agent of agents) agentDrafts.removeSkill(project, agent, name);
  });

export const useAddOnline = (project: string) =>
  useSkillChange(
    project,
    (skill: Omit<RequestPayload<'addOnline'>, 'project'>) =>
      askOffice('addOnline', { project, ...skill })
  );

export const useSourcesQuery = (project: string) =>
  useQuery({
    queryKey: ['skill-sources', project],
    queryFn: () => askOffice('checkUpdates', { project }),
  });

export const useCheckUpdates = (project: string) => {
  const client = useQueryClient();
  const queryKey = ['skill-sources', project];
  return useMutation({
    mutationFn: async () => {
      // Or an older answer could land on top of this one.
      await client.cancelQueries({ queryKey });
      return askOffice('checkUpdates', { project, asked: true });
    },
    onSuccess: (check) => {
      client.setQueryData(queryKey, check);
      return client.invalidateQueries({ queryKey: ['skill-update', project] });
    },
  });
};

export const useSkillUpdateQuery = (project: string, name: string) =>
  useQuery({
    queryKey: ['skill-update', project, name],
    queryFn: () => askOffice('readUpdate', { project, name }),
    gcTime: 0,
    // Nothing may change while you read it.
    staleTime: Number.POSITIVE_INFINITY,
  });

const useSourceChange = <T extends { name: string }>(
  project: string,
  ask: (variables: T) => Promise<unknown>
) => {
  const client = useQueryClient();
  return useSkillChange(project, async (variables: T) => {
    try {
      await ask(variables);
    } catch (error) {
      // The skill can have changed since you opened the update.
      await client.invalidateQueries({
        queryKey: ['skill-update', project, variables.name],
      });
      throw error;
    } finally {
      await Promise.all(
        [
          ['skill-sources', project],
          ['skill', project, 'project', variables.name],
        ].map((queryKey) => client.invalidateQueries({ queryKey }))
      );
    }
  });
};

type NamedPayload = Omit<RequestPayload<'keepMine'>, 'project'>;

export const useApplyUpdate = (project: string) =>
  useSourceChange(
    project,
    (update: Omit<RequestPayload<'applyUpdate'>, 'project'>) =>
      askOffice('applyUpdate', { project, ...update })
  );

export const useKeepMine = (project: string) =>
  useSourceChange(project, (skill: NamedPayload) =>
    askOffice('keepMine', { project, ...skill })
  );

export const useRestoreOld = (project: string) =>
  useSourceChange(project, (skill: NamedPayload) =>
    askOffice('restoreOld', { project, ...skill })
  );

export const useLinkSource = (project: string) =>
  useSourceChange(
    project,
    (link: Omit<RequestPayload<'linkSource'>, 'project'>) =>
      askOffice('linkSource', { project, ...link })
  );
