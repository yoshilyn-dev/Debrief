/** The description an agent gets by itself: the first line of its job. */
export const describeAgent = (job: string) =>
  job
    .split('\n')
    .map((line) => line.replace(/^[#>*\s-]+/, '').trim())
    .find(Boolean)
    ?.slice(0, 200) ?? 'Has no job yet.';
