import type { RuleSchema } from '~shared/contract';

/** When it loads, in a few words. The `total` is null until it is counted. */
export const nameLoad = (
  loads: RuleSchema['loads'],
  total: number | null
): string => {
  if (loads === 'start') return 'Always';
  if (loads === 'never') return 'Not by itself';
  if (total === null) return '';
  if (total === 0) return 'Fits no files';
  return total === 1 ? '1 file' : `${total} files`;
};
