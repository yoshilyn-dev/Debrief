import { expect, test } from 'vitest';

import { listChatProjects } from './listChatProjects';

const EVERY = { value: '', name: 'Every project' };

test('has each project with chats once, by name', () => {
  const chats = [
    { project: 'D:\\shop', projectName: 'shop' },
    { project: 'D:\\blog', projectName: 'blog' },
    { project: 'D:\\shop', projectName: 'shop' },
  ];
  expect(listChatProjects(chats)).toEqual([
    EVERY,
    { value: 'D:\\blog', name: 'blog' },
    { value: 'D:\\shop', name: 'shop' },
  ]);
});

test('is only every project without chats', () => {
  expect(listChatProjects([])).toEqual([EVERY]);
});
