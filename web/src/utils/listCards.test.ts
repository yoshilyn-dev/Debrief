import { describe, expect, it } from 'vitest';

import { listCards } from './listCards';

const TOP = '---\nname: bob\n---\n\n';
const READS = '\nRead first:\n- AGENTS.md\n';

describe('listCards', () => {
  it('leaves out the top part and the files it reads first', () => {
    const cards = listCards(`${TOP}## A\n\nOne.\n\n## B\n\nTwo.\n${READS}`);
    expect(cards).toEqual([
      { index: 1, title: 'A', body: 'One.', canUp: false, canDown: true },
      { index: 2, title: 'B', body: 'Two.', canUp: true, canDown: false },
    ]);
  });
  it('says that text without a heading has to stay first', () => {
    const [first, second] = listCards(`${TOP}You build.\n\n## A\n\nOne.\n`);
    expect(first).toMatchObject({ title: '', canUp: false, canDown: false });
    expect(second).toMatchObject({ title: 'A', canUp: false });
  });
  it('is empty without any text', () => {
    expect(listCards(TOP.trimEnd())).toEqual([]);
  });
});
