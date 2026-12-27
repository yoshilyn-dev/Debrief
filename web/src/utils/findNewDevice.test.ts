import { describe, expect, it } from 'vitest';

import { findNewDevice } from './findNewDevice';

const createDevice = (id: string, name = 'Phone') => ({
  id,
  name,
  pairedAt: 0,
  lastSeen: null,
});

describe('findNewDevice', () => {
  it('finds the one that was not there before', () => {
    const devices = [createDevice('a'), createDevice('b')];
    expect(findNewDevice(devices, ['a'])?.id).toBe('b');
  });
  it('goes by id, so two can have the same name', () => {
    const devices = [createDevice('a', 'iPhone'), createDevice('b', 'iPhone')];
    expect(findNewDevice(devices, ['b'])?.id).toBe('a');
  });
  it('finds nothing when one was only removed', () => {
    expect(findNewDevice([createDevice('a')], ['a', 'b'])).toBeUndefined();
    expect(findNewDevice([], [])).toBeUndefined();
  });
});
