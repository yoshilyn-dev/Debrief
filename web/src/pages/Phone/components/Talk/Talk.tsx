import { useState } from 'react';

import { Feed } from '../../../Office/components/Chat/components/Feed/Feed';
import { Choose } from '../Choose/Choose';
import { NeedCard } from '../NeedCard/NeedCard';
import { Quiet } from '../Quiet/Quiet';
import { Said } from '../Said/Said';
import { SayBox } from '../SayBox/SayBox';

import {
  useCreateTicket,
  useMessageTicket,
} from '~/hooks/queries/boardQueries';
import { useKeptText } from '~/hooks/useKeptText';
import type { Screen } from '~/hooks/useScreens';
import { useSteadyClicks } from '~/hooks/useSteadyClicks';
import type { LoadedBoard } from '~/utils/addTickets';
import type { Need } from '~/utils/listNeeds';
import { listReceivers } from '~/utils/listReceivers';
import type { ChatItem } from '~shared/contract';

const NO_ITEMS: ChatItem[] = [];
const NEW = 'new';

type Props = {
  board: LoadedBoard;
  needs: Need[];
  onOpen: (screen: Screen) => void;
};

export const Talk = ({ board, needs, onOpen }: Props) => {
  const { project, said, flow } = board;
  const name = `talk ${project}`;
  const [text] = useKeptText(name);
  const createTicket = useCreateTicket();
  const messageTicket = useMessageTicket();
  const keepSteady = useSteadyClicks(needs.map(({ key }) => key).join());

  const receivers = listReceivers(board);
  const usual = String(receivers[0]?.id ?? NEW);
  const [picked, setPicked] = useState<string | null>(null);
  // While you type, it must not go to somebody else all of a sudden.
  if (text && picked === null) setPicked(usual);
  const to = picked ?? usual;
  const options = [
    ...receivers.map((one) => ({ value: String(one.id), name: one.name })),
    ...(to === NEW || receivers.some(({ id }) => String(id) === to)
      ? []
      : [{ value: to, name: `Ticket ${to}` }]),
    { value: NEW, name: 'A new ticket' },
  ];
  const chosen = options.find(({ value }) => value === to)?.name;

  const send = async (words: string) => {
    if (to === NEW) {
      const { ticket } = await createTicket.mutateAsync({
        project,
        text: words,
      });
      setPicked(null);
      return `Ticket ${ticket} is on the board.`;
    }
    await messageTicket.mutateAsync({
      project,
      ticket: Number(to),
      text: words,
    });
    setPicked(null);
    return '';
  };

  return (
    <>
      <Feed
        label='Live comms'
        items={NO_ITEMS}
        sent={said.findLast(({ from }) => from === 'you')?.at ?? 0}
      >
        {!said.length && !needs.length && (
          <Quiet title='Nothing said yet'>
            <p>
              Your agents talk here while they work. Write below what you want
              to have done.
            </p>
          </Quiet>
        )}
        <Said said={said} flow={flow} />
        <div className='phone-cards' onClickCapture={keepSteady}>
          {needs.map((need) => (
            <NeedCard key={need.key} need={need} onOpen={onOpen} />
          ))}
        </div>
      </Feed>
      <SayBox
        name={name}
        placeholder={
          to === NEW ? 'What do you want?' : `Message ${chosen ?? ''}`
        }
        onSend={send}
      >
        <span>To</span>
        <Choose
          label='Who gets this message'
          value={to}
          options={options}
          onChange={setPicked}
        />
      </SayBox>
    </>
  );
};
