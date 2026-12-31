export type Maker = 'claude' | 'antigravity';

export const ANTIGRAVITY = 'antigravity/';

export const findMaker = (model: string): Maker =>
  model.startsWith(ANTIGRAVITY) ? 'antigravity' : 'claude';

export const nameMaker = (maker: Maker): 'Claude' | 'Antigravity' =>
  maker === 'claude' ? 'Claude' : 'Antigravity';
