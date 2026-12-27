import { type FormEvent, useState } from 'react';

import { Mascot } from '~/components/Mascot/Mascot';
import { Problem } from '~/components/Problem/Problem';

const LONGEST = 60;

type Props = {
  hasCode: boolean;
  isPending: boolean;
  problem: string;
  onPair: (name: string) => void;
};

export const Pairing = ({ hasCode, isPending, problem, onPair }: Props) => {
  const [name, setName] = useState('');
  const own = name.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (own && !isPending) onPair(own);
  };

  return (
    <main className='phone phone-pairing'>
      <Mascot name='claude' pose={hasCode ? 'cheer' : 'sleep'} scale={3} />
      <h1>{hasCode ? 'Pair this device' : 'This device is not paired'}</h1>
      <p>
        {hasCode
          ? 'Give it a name, so you can tell it apart on your computer.'
          : 'On your computer, open Setup in Debrief. Under Phone, turn remote access on and show a code. Scan it with this device.'}
      </p>
      {problem && <Problem text={problem} />}
      {hasCode && (
        <form onSubmit={submit}>
          <label htmlFor='device'>Name of this device</label>
          <input
            id='device'
            type='text'
            maxLength={LONGEST}
            autoComplete='off'
            placeholder='My phone'
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button type='submit' className='button' disabled={!own || isPending}>
            {isPending ? 'Pairing' : 'Pair'}
          </button>
        </form>
      )}
    </main>
  );
};
