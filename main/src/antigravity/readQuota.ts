import { z } from 'zod';

import { readJson } from './readJson';

import type { UsageSchema } from '~shared/contract';

type Limits = NonNullable<UsageSchema['limits']['claude']>;

const NO_QUOTA = /no (account )?quota summary is available/i;

const bucketSchema = z.object({
  window: z.string().nullish(),
  disabled: z.boolean().nullish(),
  remaining_fraction: z.number().nullish(),
  reset_time: z.iso.datetime({ offset: true }).nullish().catch(null),
});
const quotaSchema = z.object({
  command: z.object({
    data: z.object({
      groups: z
        .array(
          z.object({
            name: z.string(),
            buckets: z.array(bucketSchema).nullish(),
          })
        )
        .nullish(),
    }),
  }),
});

/** Reads what `agy usage --json` prints. It has models of other companies too. */
export const readQuota = (printed: string): Limits => {
  if (NO_QUOTA.test(printed)) return { five: null, week: null };
  const quota = readJson(quotaSchema, printed);
  if (!quota) throw new Error('agy could not say what is left of your plan.');
  const group = quota.command.data.groups?.find(({ name }) =>
    /gemini/i.test(name)
  );
  const find = (window: RegExp) => {
    const bucket = group?.buckets?.find((each) =>
      window.test(each.window ?? '')
    );
    const left = bucket?.remaining_fraction;
    if (!bucket || bucket.disabled || left == null) return null;
    const until = bucket.reset_time ? Date.parse(bucket.reset_time) : null;
    return { used: Math.min(100, Math.max(0, 100 - left * 100)), until };
  };
  return { five: find(/^(5|five)/i), week: find(/^week/i) };
};
