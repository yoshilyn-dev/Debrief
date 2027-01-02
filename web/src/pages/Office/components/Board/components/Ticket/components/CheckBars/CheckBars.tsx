import type { TicketSchema } from '~shared/board';

export const CheckBars = ({ checks }: Pick<TicketSchema, 'checks'>) => {
  const passed = checks.filter(({ state }) => state === 'passed').length;
  return (
    <div className='check-bars'>
      <span className='bars' aria-hidden='true'>
        {checks.map(({ state }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the checks never change place
          <i key={index} className={state} />
        ))}
      </span>
      <span aria-hidden='true'>{`${passed}/${checks.length}`}</span>
      <span className='unseen'>{`${passed} of ${checks.length} checks`}</span>
    </div>
  );
};
