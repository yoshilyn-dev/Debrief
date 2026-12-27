import { useEffect } from 'react';

import { Device } from './components/Device/Device';
import { Pairing } from './components/Pairing/Pairing';

import { Problem } from '~/components/Problem/Problem';
import {
  useRemoteQuery,
  useRemoteTurning,
  useTurnRemote,
} from '~/hooks/queries/remoteQueries';
import { useFocusBack } from '~/hooks/useFocusBack';
import { useStored } from '~/hooks/useStored';
import { linkSites } from '~/utils/linkSites';

export const Phone = () => {
  const { data, error } = useRemoteQuery();
  const turn = useTurnRemote();
  const turning = useRemoteTurning();
  const isTurning = turning !== null;
  const [wasOn, setWasOn] = useStored<boolean>('office-remote-was-on');
  useFocusBack(isTurning);

  const isOn = data?.on === true;
  useEffect(() => {
    if (isOn && !wasOn) setWasOn(true);
  }, [isOn, wasOn, setWasOn]);

  if (!data) {
    return error && <Problem text='Phone could not be read.' error={error} />;
  }
  const { address, problem, devices } = data;

  return (
    <section className='phone' aria-labelledby='phone'>
      <h3 id='phone'>Phone</h3>
      <label className='field across'>
        <span>Remote access</span>
        <input
          type='checkbox'
          role='switch'
          className='switch'
          checked={turning ?? isOn}
          aria-checked={turning ?? isOn}
          disabled={isTurning}
          onChange={({ target }) => turn.mutate(target.checked)}
          onKeyDown={({ key, currentTarget }) => {
            if (key === 'Enter') currentTarget.click();
          }}
        />
        <small>
          It is off after each start of Debrief. While it is on, paired devices
          can answer agents and send tickets.
        </small>
      </label>
      {!isOn && !wasOn && (
        <small>
          When you turn it on, Tailscale puts this computer’s name on a public
          list.
        </small>
      )}
      <p role='status'>
        {isTurning && (turning ? 'Starting…' : 'Turning off…')}
      </p>
      {!isTurning && turn.isError && (
        <Problem text='That did not work.' error={turn.error} />
      )}
      {!isTurning && problem && (
        <div className='problem' role='alert'>
          <p>
            {linkSites(problem).map(({ text, href }, index) =>
              href ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: the pieces only have their place
                <a key={index} href={href} target='_blank' rel='noreferrer'>
                  {text}
                </a>
              ) : (
                text
              )
            )}
          </p>
        </div>
      )}
      {!isTurning && address && (
        <>
          <p>
            Address <code>{address}</code>
          </p>
          <Pairing devices={devices} />
        </>
      )}
      {devices.length > 0 ? (
        <ul aria-label='Paired devices'>
          {devices.map((device) => (
            <Device key={device.id} device={device} />
          ))}
        </ul>
      ) : (
        !isTurning && isOn && <small>No paired devices yet.</small>
      )}
    </section>
  );
};
