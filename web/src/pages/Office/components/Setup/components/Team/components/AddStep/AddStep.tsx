import { Picker } from '~/components/Picker/Picker';
import { KIND_TEXT } from '~/constants/kinds';
import { joinWords } from '~/utils/joinWords';
import type { KindSchema, StepSchema } from '~shared/board';
import { KINDS } from '~shared/steps';

type Props = {
  label: string;
  /** Steps of other workflows that belong here, with who uses them. */
  others: { step: StepSchema; routes: string[] }[];
  isFull: boolean;
  onNew: (kind: KindSchema) => void;
  onOther: (step: StepSchema) => void;
};

export const AddStep = ({ label, others, isFull, onNew, onOther }: Props) => {
  const fresh = KINDS.map((kind, index) => ({
    value: `new ${kind}`,
    ...KIND_TEXT[kind],
    title: index ? undefined : 'New step',
  }));
  const known = others.map(({ step, routes }, index) => ({
    value: step.id,
    name: step.name,
    about: routes.length ? `Also in ${joinWords(routes)}` : 'Not used yet',
    title: index ? undefined : 'A step you already have',
  }));
  const options = [...(isFull ? [] : fresh), ...known];

  return (
    <div className='add-step'>
      {options.length ? (
        <Picker<string>
          label={label}
          face='+'
          value=''
          options={options}
          onChange={(value) => {
            const other = others.find(({ step }) => step.id === value);
            const kind = KINDS.find((one) => value === `new ${one}`);
            if (other) onOther(other.step);
            else if (kind) onNew(kind);
          }}
        />
      ) : (
        <button
          type='button'
          className='picker'
          aria-label={`${label}. You have 12 steps already, and that is the most.`}
          title='You have 12 steps already, and that is the most.'
          disabled
        >
          <span>+</span>
        </button>
      )}
    </div>
  );
};
