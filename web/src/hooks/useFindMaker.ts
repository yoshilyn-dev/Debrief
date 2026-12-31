import { useModelsQuery } from '~/hooks/queries/accountQueries';
import { findMaker, type Maker } from '~shared/makers';

/** For the model of an agent. Undefined while the default is not known. */
export const useFindMaker = () => {
  const usual = useModelsQuery().data?.start.model;
  return (model: string | undefined): Maker | undefined => {
    const used = model === 'inherit' ? usual : model;
    return used ? findMaker(used) : undefined;
  };
};
