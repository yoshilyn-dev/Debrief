import { Paired } from './components/Paired/Paired';
import { Pairing } from './components/Pairing/Pairing';
import { Quiet } from './components/Quiet/Quiet';

import { usePairing } from '~/hooks/usePairing';
import { usePressed } from '~/hooks/usePressed';
import { useTappedTicket } from '~/hooks/useTappedTicket';
import type { TicketPayloadSchema } from '~shared/contract';

type Props = {
  firstCode: string | null;
  firstTicket: TicketPayloadSchema | null;
};

export const Phone = ({ firstCode, firstTicket }: Props) => {
  usePressed();
  const { status, code, pair } = usePairing(firstCode);
  const { tapped, forget } = useTappedTicket(firstTicket);

  // Paired a moment ago, and the first answer is still on its way.
  const isArriving = !code && pair.isSuccess && status === 'pairing';
  const isNew = status === 'pairing' || (status === 'starting' && pair.error);

  if (code || (isNew && !isArriving)) {
    return (
      <Pairing
        hasCode={code !== null}
        isPending={pair.isPending}
        problem={pair.error?.message ?? ''}
        onPair={pair.mutate}
      />
    );
  }
  if (status === 'starting' || isArriving) {
    return (
      <main className='phone phone-start'>
        <Quiet pose='idle' title='Connecting to your computer'>
          <p>This takes a few seconds.</p>
        </Quiet>
      </main>
    );
  }
  return <Paired tapped={tapped} onOpened={forget} />;
};
