import { describe, expect, it, vi } from 'vitest';

import { takeTicket } from './takeTicket';

const open = (search: string, hash = '') => {
  const replaceState = vi.fn();
  const past = { state: null, replaceState };
  const ticket = takeTicket({ search, hash, pathname: '/' }, past);
  return { ticket, replaceState };
};

describe('takeTicket', () => {
  it('takes the ticket out of the address', () => {
    const project = 'D:\\my work\\a&b #1+é';
    const asked = new URLSearchParams({ project, ticket: '12' });
    const { ticket, replaceState } = open(`?${asked}`);
    expect(ticket).toEqual({ project, ticket: 12 });
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/');
  });

  it('leaves an address without a ticket alone', () => {
    const { ticket, replaceState } = open('');
    expect(ticket).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('keeps a pairing code in the address', () => {
    const { replaceState } = open('?project=a&ticket=1', '#abc');
    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/#abc');
  });

  it.each([
    '?project=a',
    '?ticket=1',
    '?project=&ticket=1',
    '?project=a&ticket=0',
    '?project=a&ticket=-1',
    '?project=a&ticket=1.5',
    '?project=a&ticket=x',
  ])('opens nothing for %s', (search) => {
    const { ticket, replaceState } = open(search);
    expect(ticket).toBeNull();
    expect(replaceState).toHaveBeenCalledOnce();
  });
});
