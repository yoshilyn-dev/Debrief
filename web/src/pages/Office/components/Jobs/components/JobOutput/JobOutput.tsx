import { Output } from '../Output/Output';

import { useOutputQuery } from '~/hooks/queries/jobQueries';

type Props = { id: string; isRunning: boolean };

export const JobOutput = ({ id, isRunning }: Props) => {
  const { data, error } = useOutputQuery(id, isRunning);
  return (
    <Output
      data={data}
      error={error}
      empty={isRunning ? 'It said nothing yet.' : 'It said nothing.'}
    />
  );
};
