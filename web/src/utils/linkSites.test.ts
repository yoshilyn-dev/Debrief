import { describe, expect, it } from 'vitest';

import { linkSites } from './linkSites';

const listLinks = (text: string) =>
  linkSites(text).flatMap(({ href }) => href ?? []);

describe('linkSites', () => {
  it('links a site that is written without https', () => {
    expect(
      linkSites('Turn them on at login.tailscale.com/admin/dns. Then go on.')
    ).toEqual([
      { text: 'Turn them on at ', href: null },
      {
        text: 'login.tailscale.com/admin/dns',
        href: 'https://login.tailscale.com/admin/dns',
      },
      { text: '. Then go on.', href: null },
    ]);
  });
  it('keeps a full address as it is', () => {
    const link = 'https://login.tailscale.com/f/serve?node=n1';
    expect(linkSites(`Turn it on at ${link} Then go on.`)).toEqual([
      { text: 'Turn it on at ', href: null },
      { text: link, href: link },
      { text: ' Then go on.', href: null },
    ]);
  });
  it('finds more than one', () => {
    expect(listLinks('tailscale.com/download or https://a.b/c')).toEqual([
      'https://tailscale.com/download',
      'https://a.b/c',
    ]);
  });
  it('leaves files, numbers and plain sentences alone', () => {
    expect(listLinks('Start tailscale.exe. Then go on.')).toEqual([]);
    expect(listLinks('C:\\Tools/tailscale.exe/x and ./a.sock/b')).toEqual([]);
    expect(listLinks('127.0.0.1:47600/ is used, and/or closed')).toEqual([]);
  });
  it('gives nothing for an empty text', () => {
    expect(linkSites('')).toEqual([]);
  });
});
