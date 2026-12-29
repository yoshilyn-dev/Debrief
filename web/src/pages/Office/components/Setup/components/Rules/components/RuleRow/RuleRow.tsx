import { forwardRef, useSyncExternalStore } from 'react';

import { MascotPicture } from '~/components/MascotPicture/MascotPicture';
import { useRuleMatchesQuery } from '~/hooks/queries/ruleQueries';
import { chooseMascot } from '~/utils/chooseMascot';
import { joinWords } from '~/utils/joinWords';
import { nameLoad } from '~/utils/nameLoad';
import { nameRule } from '~/utils/nameRule';
import { ruleDrafts } from '~/utils/ruleDrafts';
import type { SetupSchema } from '~shared/board';
import type { RuleSchema } from '~shared/contract';
import { nameAgent } from '~shared/nameAgent';

type Props = {
  project: string;
  rule: RuleSchema;
  setup: SetupSchema | undefined;
  onOpen: () => void;
};

export const RuleRow = forwardRef<HTMLButtonElement, Props>(
  ({ project, rule, setup, onOpen }, ref) => {
    const { path, about, loads, paths } = rule;
    useSyncExternalStore(ruleDrafts.subscribe, ruleDrafts.readSaved);
    const matches = useRuleMatchesQuery(
      project,
      loads === 'paths' ? paths : []
    );
    const total = matches.data?.total ?? null;
    const isUseless = loads === 'never' || (loads === 'paths' && total === 0);
    const readers =
      setup?.agents.filter(({ reads }) => reads.includes(path)) ?? [];
    const readBy = `Read first by ${joinWords(readers.map(({ name }) => nameAgent(name)))}`;

    return (
      <li>
        <button ref={ref} type='button' className='skill-row' onClick={onOpen}>
          <b>{nameRule(path)}</b>
          {readers.length > 0 && (
            <span className='skill-users' title={readBy}>
              <span className='unseen'>{readBy}</span>
              {readers.map(({ name }) => (
                <MascotPicture
                  key={name}
                  name={chooseMascot(name, setup?.flow)}
                  scale={1}
                />
              ))}
            </span>
          )}
          {about && <span className='skill-about'>{about}</span>}
          <small>
            {isUseless ? (
              <i className='skill-mark rule-mark'>{nameLoad(loads, total)}</i>
            ) : (
              nameLoad(loads, total)
            )}
            {ruleDrafts.read(project, path) && (
              <i className='skill-mark counts'>Not saved</i>
            )}
          </small>
        </button>
      </li>
    );
  }
);
