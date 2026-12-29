import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { OpenCard } from './components/OpenCard/OpenCard';

import { followSection } from '~/utils/followSection';
import { listCards } from '~/utils/listCards';
import {
  addSection,
  changeSection,
  moveSection,
  removeSection,
  splitSections,
} from '~shared/sections/sections';

type Edit = {
  index: number;
  title: string;
  body: string;
  isNew: boolean;
  /** The file when you opened the section. */
  before: string;
  /** The file with what you typed. When it changed elsewhere, this is over. */
  text: string;
};

type Props = {
  title: string;
  text: string;
  onText: (text: string) => void;
};

/** The sections of an md file, as cards that you change one by one. */
export const Sections = ({ title: heading, text, onText }: Props) => {
  const [last, setLast] = useState<Edit | null>(null);
  const edit = last?.text === text ? last : null;
  const list = useRef<HTMLUListElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  // A "#" makes a new section, so the others wait until you are done typing.
  const shown = edit?.before ?? text;
  const cards = useMemo(() => listCards(shown), [shown]);

  const focusCard = (place: number, wanted: string) => {
    const card = list.current?.children[place];
    const button =
      card?.querySelector<HTMLElement>(`${wanted}:enabled`) ??
      card?.querySelector<HTMLElement>('.part-edit') ??
      add.current;
    button?.focus();
  };
  const open = (index: number, now = text, isNew = false) => {
    const part = splitSections(now)[index];
    if (!part) return setLast(null);
    const { title, body } = part;
    setLast({ index, title, body, isNew, before: now, text: now });
  };
  const type = (now: Edit, change: { title?: string; body?: string }) => {
    const { title, body } = { ...now, ...change };
    const next = changeSection(now.before, now.index, { title, body });
    setLast({ ...now, title, body, text: next });
    onText(next);
  };
  const move = (place: number, by: -1 | 1) => {
    const index = cards[place]?.index;
    if (index === undefined) return;
    flushSync(() => onText(moveSection(text, index, by)));
    focusCard(place + by, by < 0 ? '.part-up' : '.part-down');
  };
  const close = (place: number) => {
    flushSync(() => setLast(null));
    focusCard(place, '.part-edit');
  };

  return (
    <>
      <h3>{heading}</h3>
      <ul ref={list} className='agent-parts'>
        {cards.map(({ index, title, body, canUp, canDown }, place) => {
          const name = title || 'No title';
          return edit?.index === index ? (
            <li key={index} className='agent-part open'>
              <OpenCard
                title={edit.title}
                body={edit.body}
                isNew={edit.isNew}
                makesMore={listCards(text).length > cards.length}
                onChange={(change) => type(edit, change)}
                onDone={() => close(place)}
                onRemove={() => {
                  flushSync(() => onText(removeSection(edit.before, index)));
                  focusCard(place, '.part-edit');
                }}
              />
            </li>
          ) : (
            <li key={index} className='agent-part'>
              <header>
                <h4>{name}</h4>
                <button
                  type='button'
                  className='part-tool part-up'
                  aria-label={`Move “${name}” up`}
                  disabled={!canUp || edit !== null}
                  onClick={() => move(place, -1)}
                >
                  ↑
                </button>
                <button
                  type='button'
                  className='part-tool part-down'
                  aria-label={`Move “${name}” down`}
                  disabled={!canDown || edit !== null}
                  onClick={() => move(place, 1)}
                >
                  ↓
                </button>
                <button
                  type='button'
                  className='part-tool part-edit'
                  aria-label={`Edit “${name}”`}
                  onClick={() =>
                    open(
                      edit
                        ? followSection(edit.before, text, edit.index, index)
                        : index
                    )
                  }
                >
                  Edit
                </button>
              </header>
              {body.trim() && <p>{body}</p>}
            </li>
          );
        })}
      </ul>
      <button
        ref={add}
        type='button'
        className='part-add'
        onClick={() => {
          const next = addSection(text);
          onText(next);
          open(listCards(next).at(-1)?.index ?? -1, next, true);
        }}
      >
        Add a section
      </button>
    </>
  );
};
