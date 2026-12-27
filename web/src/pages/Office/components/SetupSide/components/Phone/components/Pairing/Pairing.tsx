import { useEffect, useMemo, useState } from 'react';

import { Problem } from '~/components/Problem/Problem';
import { useStartPairing } from '~/hooks/queries/remoteQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { useTimeLeft } from '~/hooks/useTimeLeft';
import { describeTimeLeft } from '~/utils/describeTimeLeft';
import { drawQr } from '~/utils/drawQr';
import { findNewDevice } from '~/utils/findNewDevice';
import type { RemoteSchema } from '~shared/contract';

/** The white edge that a camera needs around the code. */
const EDGE = 4;

type Props = { devices: RemoteSchema['devices'] };

export const Pairing = ({ devices }: Props) => {
  const { data: code, error, isPending, mutate, reset } = useStartPairing();
  const [pairedId, setPairedId] = useState<string | null>(null);
  const left = useTimeLeft(code?.until);
  const url = code?.url;
  const qr = useMemo(() => (url ? drawQr(url) : null), [url]);

  const newId = code && findNewDevice(devices, code.known)?.id;
  useEffect(() => {
    if (!newId) return;
    setPairedId(newId);
    reset();
  }, [newId, reset]);

  const paired = devices.find(({ id }) => id === (newId ?? pairedId));
  const isLive = left > 0 && !newId;
  const isOld = code !== undefined && !isLive && !newId;
  const isBusy = isPending || isLive;
  useFocusBack(isBusy);

  return (
    <>
      <p role='status'>
        {isLive
          ? 'Scan this code with your phone.'
          : isOld
            ? 'This code is too old.'
            : paired && `Paired: ${paired.name}`}
      </p>
      {isLive && qr && (
        <>
          <svg
            className='qr'
            role='img'
            aria-label='QR code to pair a device'
            viewBox={`${-EDGE} ${-EDGE} ${qr.size + 2 * EDGE} ${qr.size + 2 * EDGE}`}
            shapeRendering='crispEdges'
          >
            <path d={qr.path} />
          </svg>
          <small role='timer'>{describeTimeLeft(left)}</small>
        </>
      )}
      {error && <Problem text='There is no code.' error={error} />}
      <button
        type='button'
        className='button'
        disabled={isBusy}
        onClick={() => {
          setPairedId(null);
          mutate();
        }}
      >
        {isOld ? 'New code' : 'Pair a device'}
      </button>
    </>
  );
};
