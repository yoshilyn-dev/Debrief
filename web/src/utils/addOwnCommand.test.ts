import { describe, expect, it } from 'vitest';

import { addOwnCommand } from './addOwnCommand';

const own = (id: number) => `echo ${id}`;

describe('addOwnCommand', () => {
  it('puts the newest last', () => {
    expect(addOwnCommand([own(1)], own(2))).toEqual([own(1), own(2)]);
  });
  it('keeps the last 50', () => {
    let commands: string[] = [];
    for (let id = 1; id <= 51; id += 1) {
      commands = addOwnCommand(commands, own(id));
    }
    expect(commands).toHaveLength(50);
    expect(commands[0]).toBe(own(2));
    expect(commands.at(-1)).toBe(own(51));
  });
});
