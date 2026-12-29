import { describe, expect, it } from 'vitest';

import { describeLoad } from './describeLoad';

const rule: Parameters<typeof describeLoad>[0] = {
  kind: 'rule',
  loads: 'paths',
  paths: ['src/**'],
  isBare: false,
};

describe('describeLoad', () => {
  it('says how many files fit, and when it loads', () => {
    expect(describeLoad(rule, null)).not.toContain('0');
    expect(describeLoad(rule, 1)).toContain('fits 1 file.');
    expect(describeLoad(rule, 212)).toContain('212 files');
  });
  it('says that it never loads by itself when nothing fits', () => {
    const text = describeLoad(rule, 0);
    expect(text).toContain('does not load by itself');
    expect(text).toContain('read it first');
  });
  it('says that it always counts, and why', () => {
    const start: typeof rule = { ...rule, loads: 'start' };
    expect(describeLoad({ ...start, paths: [] }, null)).toContain('every');
    expect(describeLoad({ ...start, paths: ['**'] }, null)).toContain('"**"');
    expect(
      describeLoad({ ...start, paths: ['*.ts'], isBare: true }, null)
    ).toContain('quotes');
  });
  it('does not promise that Claude Code reads AGENTS.md', () => {
    const agents: typeof rule = { ...rule, kind: 'agents', paths: [] };
    const start = describeLoad({ ...agents, loads: 'start' }, null);
    expect(start).toContain('By default');
    const never = describeLoad({ ...agents, loads: 'never' }, null);
    expect(never).toContain('imports it');
    expect(never).not.toContain('always counts');
  });
});
