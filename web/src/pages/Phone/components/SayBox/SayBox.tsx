import { type FormEvent, type ReactNode, useId } from 'react';

import { useIsMutating, useMutation } from '@tanstack/react-query';

import { Icon } from '../Icon/Icon';

import { Problem } from '~/components/Problem/Problem';
import { useConnection } from '~/hooks/useConnection';
import { useKeptText } from '~/hooks/useKeptText';

type Props = {
  /** What you typed is kept under this name. */
  name: string;
  placeholder: string;
  /** Where it goes, shown once you type. */
  children?: ReactNode;
  /** Gives what to tell you when it has arrived. */
  onSend: (text: string) => Promise<string>;
};

export const SayBox = ({ name, placeholder, children, onSend }: Props) => {
  const { status } = useConnection();
  const [text, keep] = useKeptText(name);
  const note = useId();
  const mutationKey = ['say', name];
  const { mutate, reset, data, error } = useMutation({
    mutationKey,
    mutationFn: onSend,
    onSuccess: () => keep(''),
  });
  // It goes on when you leave the page, so this counts the others too.
  const isSending = useIsMutating({ mutationKey }) > 0;
  const isOnline = status === 'online';
  const canSend = isOnline && !isSending && text.trim() !== '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSend) mutate(text.trim());
  };

  return (
    <form className={text ? 'phone-say filled' : 'phone-say'} onSubmit={submit}>
      {error && <Problem text={error.message} />}
      <p id={note} className='phone-sent' role='status'>
        {!text && data}
        {text && !isOnline && 'You can send this when the connection is back.'}
      </p>
      {children && <div className='phone-choice'>{children}</div>}
      <div className='phone-field'>
        <textarea
          rows={1}
          aria-label={placeholder}
          aria-describedby={note}
          placeholder={placeholder}
          value={text}
          readOnly={isSending}
          onChange={(event) => {
            keep(event.target.value);
            if (data || error) reset();
          }}
        />
        <button
          type='submit'
          className='phone-icon'
          aria-label='Send'
          disabled={!canSend}
        >
          <Icon name='send' />
        </button>
      </div>
    </form>
  );
};
