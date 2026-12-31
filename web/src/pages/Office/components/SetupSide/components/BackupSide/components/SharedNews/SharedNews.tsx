import { useEffect, useRef } from 'react';

import { AskFirst } from '../../../SkillSide/components/AskFirst/AskFirst';

import { SharedPart } from './components/SharedPart/SharedPart';

import { BackBar } from '~/components/BackBar/BackBar';
import { Problem } from '~/components/Problem/Problem';
import {
  useBringShared,
  useIsLookingAtRepo,
  useIsRepoWorking,
  useLastBringShared,
  useSharedNewsQuery,
} from '~/hooks/queries/backupQueries';
import { askToSend } from '~/utils/askToSend';
import { describeBrought } from '~/utils/describeBrought';
import {
  collectShared,
  readSharedDraft,
  readSharedWay,
  type SharedDraft,
} from '~/utils/sharedWays';
import { writeBringMessage } from '~/utils/writeBringMessage';
import type { SetupRepoSchema } from '~shared/contract';

const LONGEST = 5000;

const describeButton = (brought: number, open: number) => {
  if (brought > 0) return `Bring in ${brought}`;
  return open > 0 ? 'Bring in' : 'Keep all mine';
};

type Props = {
  project: string;
  repo: SetupRepoSchema;
  /** What you chose before, which can be for older commits. */
  draft: SharedDraft | null;
  onDraft: (draft: SharedDraft) => void;
  onBack: () => void;
};

export const SharedNews = ({
  project,
  repo,
  draft: kept,
  onDraft,
  onBack,
}: Props) => {
  const { branch, mustAgree, visibility } = repo;
  const shared = repo.shared ?? '';
  const { data: news, ...query } = useSharedNewsQuery(project);
  const { mutate } = useBringShared(project);
  const last = useLastBringShared(project);
  const isLooking = useIsLookingAtRepo(project);
  const isWorking = useIsRepoWorking(project);
  const isRunning = last?.status === 'pending';
  const { done, problem } = describeBrought(last ?? { status: 'idle' });
  const note = useRef<HTMLDivElement>(null);
  const wasRunning = useRef(false);

  useEffect(() => {
    // The button took the focus with it.
    const isLost = document.activeElement === document.body;
    if (wasRunning.current && !isRunning && isLost) note.current?.focus();
    wasRunning.current = isRunning;
  }, [isRunning]);

  const result = (
    <div ref={note} tabIndex={-1} className='shared-note'>
      <p role='status'>{isRunning && done}</p>
      {problem && <Problem text={problem} />}
    </div>
  );

  const showNews = () => {
    if (!news) return null;
    const { isRelated, parts, commit, sharedCommit } = news;
    const draft = readSharedDraft(news, kept);
    const { choices, brought, open } = collectShared(
      parts,
      isRelated,
      draft.choices
    );
    const text = draft.message ?? writeBringMessage(brought, shared);
    const message = text.trim();
    const label = describeButton(brought.length, open);

    return (
      <>
        {!isRelated && (
          <p>
            These branches have no common history, so Debrief can't tell who
            changed what. Each choice counts for the whole part.
          </p>
        )}
        <p>
          Lines with − are in your branch now, and lines with + are what comes
          in.
        </p>
        <ul className='shared-parts' aria-label='What the shared branch has'>
          {parts.map((part) => (
            <SharedPart
              key={part.id}
              part={part}
              isRelated={isRelated}
              way={readSharedWay(part, isRelated, draft.choices)}
              isRunning={isRunning}
              onWay={(way) =>
                onDraft({
                  ...draft,
                  choices: { ...draft.choices, [part.id]: way },
                })
              }
            />
          ))}
        </ul>
        <label className='field'>
          <span>Commit message</span>
          <input
            type='text'
            placeholder='Say what changed'
            maxLength={LONGEST}
            value={text}
            readOnly={isRunning}
            onChange={({ target }) =>
              onDraft({ ...draft, message: target.value })
            }
          />
        </label>
        <p role='status'>
          {open > 0 &&
            (open === 1
              ? '1 part still needs your choice.'
              : `${open} parts still need your choice.`)}
        </p>
        {result}
        {open > 0 || !message ? (
          <div className='buttons'>
            <button type='button' className='button' disabled>
              {label}
            </button>
          </div>
        ) : (
          <AskFirst
            // A yes counts for one press, and for what the button said.
            key={`${label} ${commit} ${sharedCommit} ${last?.submittedAt}`}
            label={label}
            isRisky={mustAgree}
            question={askToSend(visibility)}
            yes='Yes, send it'
            isPending={isWorking || isLooking}
            onDo={() =>
              mutate({
                draft,
                choices,
                brought,
                branch,
                shared,
                message,
                ...(mustAgree && { agreed: true }),
              })
            }
          />
        )}
      </>
    );
  };

  return (
    <>
      <BackBar to='Linked repo' onBack={onBack} />
      <h2>New in the shared branch</h2>
      <p>
        {`This changes only your branch ${branch}. This project gets it when you take it over.`}
      </p>
      {query.isPending && <p role='status'>Reading what is new.</p>}
      {query.isError && (
        <Problem
          text='It could not be read.'
          error={query.error}
          onRetry={query.refetch}
        />
      )}
      {news === null && !query.isError && (
        <p>There is nothing new in the shared branch any more.</p>
      )}
      {news && !query.isError ? showNews() : result}
    </>
  );
};
