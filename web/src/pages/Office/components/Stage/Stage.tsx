import { type CSSProperties, type ReactNode, useRef } from 'react';

import { Light } from './components/Light/Light';
import { Motion } from './components/Motion/Motion';

import type { StepSchema } from '~shared/board';

type Column = Pick<StepSchema, 'id' | 'name'>;

type Props = {
  steps: Column[];
  lit: (step: string) => boolean;
  renderTitle?: (column: Column) => ReactNode;
  renderStep: (step: string) => ReactNode;
};

export const Stage = ({
  steps,
  lit,
  renderTitle = ({ name }) => name,
  renderStep,
}: Props) => {
  const stage = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={stage}
      className='stage'
      style={{ '--count': steps.length } as CSSProperties}
    >
      <Motion className='stage-content'>
        <Light lit={steps.map(({ id }) => lit(id))} stage={stage} />
        <div className='columns'>
          {steps.map((column) => (
            <section
              key={column.id}
              className={`column${lit(column.id) ? ' lit' : ''}`}
            >
              <h2 title={column.name}>{renderTitle(column)}</h2>
              {renderStep(column.id)}
            </section>
          ))}
        </div>
      </Motion>
    </div>
  );
};
