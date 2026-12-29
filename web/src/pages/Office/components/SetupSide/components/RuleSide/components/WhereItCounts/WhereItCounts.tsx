import { Problem } from '~/components/Problem/Problem';
import { useRuleMatchesQuery } from '~/hooks/queries/ruleQueries';
import { useSettled } from '~/hooks/useSettled';
import { useTyped } from '~/hooks/useTyped';
import { describeLoad } from '~/utils/describeLoad';
import { nameLoad } from '~/utils/nameLoad';
import type { RuleSchema } from '~shared/contract';
import { changePaths } from '~shared/rules/changePaths';
import { hasBare, isScoped, readPaths } from '~shared/rules/readPaths';

const toLines = (typed: string) =>
  typed
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

type Props = {
  project: string;
  rule: RuleSchema;
  text: string;
  onText: (text: string) => void;
};

export const WhereItCounts = ({ project, rule, text, onText }: Props) => {
  const isRule = rule.kind === 'rule';
  const lines = useTyped(text, onText);
  const paths = isRule ? readPaths(text) : [];
  const shown = paths.join('\n');
  const settled = useSettled(shown);
  // The file on disk can say something else than what you typed.
  const loads = !isRule ? rule.loads : isScoped(text) ? 'paths' : 'start';
  const matches = useRuleMatchesQuery(
    project,
    loads === 'paths' ? toLines(settled) : []
  );
  const counted = settled === shown ? matches.data : undefined;
  const total = counted?.total ?? null;
  const isBare = isRule && hasBare(text);
  const isWarning = loads === 'never' || (loads === 'paths' && total === 0);

  return (
    <>
      <div className='field'>
        <h3>Where it counts</h3>
        <p className={isWarning ? 'shared rule-warning' : 'shared'}>
          {describeLoad({ kind: rule.kind, loads, paths, isBare }, total)}
        </p>
      </div>
      {isRule && (
        <label className='field'>
          <span>Only for these files</span>
          <textarea
            className='rule-paths'
            rows={2}
            spellCheck={false}
            placeholder='src/**'
            value={lines.typed ?? shown}
            onChange={({ target }) =>
              lines.type(target.value, (before) =>
                changePaths(before, toLines(target.value))
              )
            }
          />
          <small>
            One on each line, such as src/** or **/*.ts. With a / in front, it
            starts at the top of the project. Empty means that it always counts.
          </small>
        </label>
      )}
      {counted && paths.length > 1 && (
        <ul className='rule-counts'>
          {paths.map((path, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same one can be there twice
            <li key={index}>
              <code>{path}</code>
              <small>
                {path.startsWith('!')
                  ? 'Leaves files out'
                  : nameLoad('paths', counted.counts[index] ?? 0)}
              </small>
            </li>
          ))}
        </ul>
      )}
      {matches.isError && loads === 'paths' && (
        <Problem
          text='The files could not be counted.'
          error={matches.error}
          onRetry={matches.refetch}
        />
      )}
      {isRule && <small>Files that git ignores are not counted.</small>}
    </>
  );
};
