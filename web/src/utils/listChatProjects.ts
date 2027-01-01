import type { ChatSummarySchema } from '~shared/contract';

/** What the list of chats can be narrowed to. The first one is all of them. */
export const listChatProjects = (
  chats: Pick<ChatSummarySchema, 'project' | 'projectName'>[]
): { value: string; name: string }[] => {
  const names = new Map(
    chats.map(({ project, projectName }) => [project, projectName])
  );
  return [
    { value: '', name: 'Every project' },
    ...[...names]
      .map(([value, name]) => ({ value, name }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
  ];
};
