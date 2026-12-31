export const MAKERS = ['claude', 'antigravity'] as const;
export type Maker = (typeof MAKERS)[number];

export const ANTIGRAVITY = 'antigravity/';

/** What starts like this gets a button to connect Claude in the window. */
export const CONNECT_CLAUDE = 'Connect Claude first.';

/** A ticket can have more lines after it. */
export const needsClaude = (problem: string): boolean =>
  problem.startsWith(CONNECT_CLAUDE);

export const findMaker = (model: string): Maker =>
  model.startsWith(ANTIGRAVITY) ? 'antigravity' : 'claude';

export const nameMaker = (maker: Maker): 'Claude' | 'Antigravity' =>
  maker === 'claude' ? 'Claude' : 'Antigravity';
