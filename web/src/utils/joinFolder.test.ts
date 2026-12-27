import { describe, expect, it } from 'vitest';

import { joinFolder } from './joinFolder';

describe('joinFolder', () => {
  it.each([
    ['D:\\work', '', 'D:\\work'],
    ['D:\\work', 'shop', 'D:\\work\\shop'],
    ['D:\\work', 'shop/src', 'D:\\work\\shop\\src'],
    ['D:\\', 'shop', 'D:\\shop'],
    ['/home/me', 'app/src', '/home/me/app/src'],
    ['/', 'home', '/home'],
  ])('joins %s and "%s"', (project, folder, path) => {
    expect(joinFolder(project, folder)).toBe(path);
  });
});
