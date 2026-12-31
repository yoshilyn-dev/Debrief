import { fitEffort } from './fitEffort';

import { EFFORT_TEXT } from '~/constants/efforts';
import type { EffortSchema, ModelSchema } from '~shared/contract';
import { EFFORTS } from '~shared/efforts';

type Variant = { id: string; level: EffortSchema };
type Chosen = { model: string | null; effort: EffortSchema | null };

/** `Gemini 4 Hydrogen (High)` is that model on a level. Null without one. */
export const splitLevel = (
  name: string
): { name: string; level: EffortSchema } | null => {
  const [, base, word = ''] = name.match(/^(.+?)\s*\(([^()]+)\)$/) ?? [];
  // Google writes `XHigh`, where our own name is `Extra high`.
  const level = EFFORTS.find((effort) =>
    [effort, EFFORT_TEXT[effort].name.toLowerCase()].includes(
      word.toLowerCase()
    )
  );
  return base && level ? { name: base, level } : null;
};

/** Antigravity has a model of its own for each level, from low to high here. */
export const findGroup = (
  models: ModelSchema[],
  id: string | null
): { name: string; variants: Variant[] } | null => {
  const google = models.filter(({ maker }) => maker === 'antigravity');
  const chosen = google.find((model) => model.id === id);
  const name = chosen && splitLevel(chosen.name)?.name;
  if (!name) return null;
  const all = google.flatMap((model) => {
    const split = splitLevel(model.name);
    return split?.name === name ? [{ id: model.id, level: split.level }] : [];
  });
  const variants = EFFORTS.flatMap(
    (level) => all.find((variant) => variant.level === level) ?? []
  );
  return variants.length > 1 ? { name, variants } : null;
};

export const fitVariant = (
  variants: Variant[],
  wanted: EffortSchema | null
): Variant | undefined => {
  const levels = variants.map(({ level }) => level);
  const level = fitEffort(wanted ?? 'medium', levels);
  return variants.find((variant) => variant.level === level) ?? variants[0];
};

/** What the Effort bar shows, and what another level changes. */
export const readLevels = (
  models: ModelSchema[],
  { model, effort }: Chosen
): {
  levels: EffortSchema[];
  level: EffortSchema | null;
  change: (level: EffortSchema) => { effort: EffortSchema } | { model: string };
} => {
  const variants = findGroup(models, model)?.variants;
  const levels = variants
    ? variants.map(({ level }) => level)
    : (models.find(({ id }) => id === model)?.efforts ?? []);
  const own = variants?.find(({ id }) => id === model)?.level;
  return {
    levels,
    level: own ?? (levels.length ? effort : null),
    change: (level) => {
      const variant = variants?.find((each) => each.level === level);
      return variant ? { model: variant.id } : { effort: level };
    },
  };
};
