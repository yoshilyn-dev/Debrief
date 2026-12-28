import type { SourceCheckSchema } from '~shared/contract';

/** Empty when the page shows the outcome in another place already. */
export const describeCheck = ({
  sources,
  problem,
}: SourceCheckSchema): string => {
  if (problem || sources.some(({ state }) => state === 'update')) return '';
  return sources.length
    ? 'No new updates.'
    : 'No skill here is linked to a source yet.';
};
